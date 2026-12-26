"""Regression tests for critical/high/medium security hardening fixes."""
import tempfile
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from core.catalog.models import Brand, PhoneModel, Variant
from core.identity.models import Account, OTPChallenge
from core.listings.models import Listing
from core.media.storage import LocalDiskStorage
from core.operations.models import AdminRole, RoleAssignment, SponsoredAd
from core.stores.models import Membership, Store


def _noop_otp(_destination, _code):
    return None


class SecurityHardeningTests(TestCase):
    def setUp(self):
        self.user_model = get_user_model()
        self.founder = self.user_model.objects.create_superuser(
            "founder-sec", "founder-sec@example.com", "FounderPass42!"
        )
        self.owner = self.user_model.objects.create_user(
            "owner-sec", "owner-sec@example.com", "OwnerPass42!", first_name="Real Owner"
        )
        Account.objects.create(
            user=self.owner,
            phone="+249912340001",
            phone_verified=True,
            email_verified=True,
            is_merchant=True,
        )
        self.store = Store.objects.create(
            owner=self.owner,
            name="Secure Mobile",
            city="khartoum",
            address="Market St",
            phone="+249912340001",
            whatsapp="+249912340001",
            status="verified",
        )
        Membership.objects.create(store=self.store, user=self.owner, role="owner")

        self.brand = Brand.objects.create(name="SecBrand", name_ar="أمان")
        self.model = PhoneModel.objects.create(brand=self.brand, name="SecPhone 1")
        self.variant = Variant.objects.create(
            model=self.model, storage_gb=128, ram_gb=8, color="Emerald"
        )

    def test_local_public_media_blocks_path_traversal_into_evidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "public").mkdir(parents=True)
            (root / "evidence").mkdir(parents=True)
            (root / "public" / "ok.jpg").write_bytes(b"PUBLIC_OK")
            (root / "evidence" / "secret_id.pdf").write_bytes(b"%PDF-1.4 SECRET_ID")

            with override_settings(
                MEDIA_STORAGE_BACKEND="core.media.storage.LocalDiskStorage",
                MEDIA_LOCAL_ROOT=root,
                MEDIA_LOCAL_BASE_URL="http://testserver",
                R2_PUBLIC_DOMAIN="http://testserver/media-transfer",
            ):
                client = APIClient()
                ok_res = client.get("/media-transfer/public/ok.jpg")
                self.assertEqual(ok_res.status_code, 200)
                self.assertEqual(ok_res["X-Content-Type-Options"], "nosniff")

                # Encoded traversal attempt must never leak evidence/ files
                trav = client.get("/media-transfer/public/%2e%2e/evidence/secret_id.pdf")
                self.assertEqual(trav.status_code, 404)
                self.assertNotIn(b"SECRET_ID", trav.content)

                # Direct storage check also blocks traversal
                with self.assertRaises(Exception):
                    LocalDiskStorage().read_public("public/../evidence/secret_id.pdf", 1024)

                # Private signed download sets CSP sandbox + nosniff
                priv_url = LocalDiskStorage().private_url("evidence/secret_id.pdf", 600)
                path = priv_url.replace("http://testserver", "")
                priv_res = client.get(path)
                self.assertEqual(priv_res.status_code, 200)
                self.assertEqual(priv_res["X-Content-Type-Options"], "nosniff")
                self.assertIn("sandbox", priv_res["Content-Security-Policy"])

    def test_staff_add_blocks_unverified_owner_and_admin_hijack(self):
        unverified = self.user_model.objects.create_user("unv-merch", password="Pass42!")
        Account.objects.create(user=unverified, phone="+249912340099", phone_verified=False, is_merchant=True)
        unv_store = Store.objects.create(owner=unverified, status="draft")
        Membership.objects.create(store=unv_store, user=unverified, role="owner")

        victim = self.user_model.objects.create_user("victim-buyer", password="Pass42!")
        Account.objects.create(user=victim, phone="+249912340088", phone_verified=True)

        client = APIClient()
        client.force_authenticate(unverified)
        res = client.post("/api/v1/stores/me/staff", {"user_id": victim.pk}, format="json")
        self.assertEqual(res.status_code, 403)

        # Even verified owner cannot hijack founder or delegated admin via user_id
        delegated = self.user_model.objects.create_user("del-admin", password="Pass42!")
        role = AdminRole.objects.create(name="Mod", permissions=["moderate_listings"])
        RoleAssignment.objects.create(user=delegated, role=role)

        owner_client = APIClient()
        owner_client.force_authenticate(self.owner)
        res_founder = owner_client.post(
            "/api/v1/stores/me/staff", {"user_id": self.founder.pk}, format="json"
        )
        self.assertEqual(res_founder.status_code, 404)
        res_del = owner_client.post(
            "/api/v1/stores/me/staff", {"user_id": delegated.pk}, format="json"
        )
        self.assertEqual(res_del.status_code, 403)

    @override_settings(OTP_DELIVERY_BACKEND="core.tests.test_security_hardening._noop_otp")
    def test_destination_scoped_otp_cooldown_blocks_register_bombing(self):
        client = APIClient()
        payload = {
            "name": "Target User",
            "phone": "+249912340777",
            "password": "StrongPassword123!",
            "channel": "whatsapp",
        }
        first = client.post("/api/v1/auth/register", payload, format="json")
        self.assertEqual(first.status_code, 201, first.content)
        # Second registration attempt for same unverified phone within 60s is throttled
        second_client = APIClient()
        second = second_client.post("/api/v1/auth/register", payload, format="json")
        self.assertEqual(second.status_code, 429)

    def test_duplicate_flagged_listing_blocked_and_clone_starts_pending(self):
        flagged = Listing.objects.create(
            store=self.store,
            variant=self.variant,
            condition="new",
            grade="new",
            is_sealed=True,
            battery_health=100,
            warranty_months=12,
            price=Decimal("500000.00"),
            quantity=3,
            status="published",
            moderation="flagged",
        )
        approved = Listing.objects.create(
            store=self.store,
            variant=self.variant,
            condition="new",
            grade="new",
            is_sealed=True,
            battery_health=100,
            warranty_months=12,
            price=Decimal("600000.00"),
            quantity=2,
            status="published",
            moderation="approved",
        )
        client = APIClient()
        client.force_authenticate(self.owner)
        res_flag = client.post(f"/api/v1/stores/me/listings/{flagged.pk}/duplicate")
        self.assertEqual(res_flag.status_code, 409)

        res_ok = client.post(f"/api/v1/stores/me/listings/{approved.pk}/duplicate")
        self.assertEqual(res_ok.status_code, 201, res_ok.content)
        self.assertEqual(res_ok.data["data"]["moderation"], "pending")

    def test_public_ads_redact_payment_and_block_paused_ad_enumeration(self):
        today = timezone.localdate()
        paused = SponsoredAd.objects.create(
            store=self.store,
            title_ar="إعلان متوقف",
            title_en="Paused Ad",
            target_city="khartoum",
            status="paused",
            paid_amount_sdg=Decimal("99000.00"),
            payment_status="pending",
            payment_ref="BNK-SECRET-999",
            starts_at=today,
            ends_at=today + timedelta(days=7),
        )
        active = SponsoredAd.objects.create(
            store=self.store,
            title_ar="إعلان نشط",
            title_en="Active Ad",
            target_city="khartoum",
            status="active",
            paid_amount_sdg=Decimal("120000.00"),
            payment_status="paid",
            payment_ref="BNK-SECRET-123",
            starts_at=today,
            ends_at=today + timedelta(days=7),
        )
        guest = APIClient()
        self.assertEqual(guest.post(f"/api/v1/ads/{paused.pk}/impression").status_code, 404)
        self.assertEqual(guest.post(f"/api/v1/ads/{paused.pk}/click").status_code, 404)

        pub = guest.get("/api/v1/ads/active", {"city": "khartoum"})
        self.assertEqual(pub.status_code, 200)
        self.assertEqual(len(pub.data["data"]), 1)
        self.assertEqual(pub.data["data"][0]["payment_ref"], "")
        self.assertEqual(pub.data["data"][0]["paid_amount_sdg"], 0.0)
        self.assertEqual(pub.data["data"][0]["daily_stats"], [])

    def test_authenticated_chat_ignores_spoofed_sender_identity(self):
        buyer = self.user_model.objects.create_user(
            "real-buyer", password="BuyerPass42!", first_name="Real Buyer"
        )
        Account.objects.create(user=buyer, phone="+249912340555", phone_verified=True)
        client = APIClient()
        client.force_authenticate(buyer)
        res = client.post(
            f"/api/v1/stores/{self.store.pk}/messages",
            {
                "text": "Hello",
                "sender_name": "Fake Founder",
                "sender_phone": "+249999999999",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.content)
        msg = res.data["data"]["message"]
        self.assertEqual(msg["sender_name"], "Real Buyer")
        self.assertEqual(msg["sender_phone"], "+249912340555")

    def test_push_token_hijack_blocked_for_other_users_and_guests(self):
        buyer = self.user_model.objects.create_user("push-owner", password="BuyerPass42!")
        other = self.user_model.objects.create_user("push-other", password="BuyerPass42!")
        c_owner = APIClient()
        c_owner.force_authenticate(buyer)
        token = "fcm-device-token-1234567890"
        self.assertEqual(
            c_owner.post("/api/v1/me/push-token", {"token": token, "platform": "android"}, format="json").status_code,
            200,
        )
        # Unauthenticated guest cannot hijack owner's push token
        guest = APIClient()
        self.assertEqual(
            guest.post(
                "/api/v1/me/push-token",
                {"token": token, "platform": "android"},
                format="json",
                HTTP_X_CHAT_VISITOR_ID="attacker-visitor",
            ).status_code,
            403,
        )
        # Another user cannot hijack owner's push token
        c_other = APIClient()
        c_other.force_authenticate(other)
        self.assertEqual(
            c_other.post("/api/v1/me/push-token", {"token": token, "platform": "android"}, format="json").status_code,
            403,
        )

    def test_admin_ad_patch_enforces_active_cap_and_rejects_javascript_url(self):
        today = timezone.localdate()
        for idx in range(2):
            SponsoredAd.objects.create(
                store=self.store,
                title_ar=f"نشط {idx}",
                title_en=f"Active {idx}",
                status="active",
                starts_at=today,
                ends_at=today + timedelta(days=7),
            )
        third = SponsoredAd.objects.create(
            store=self.store,
            title_ar="ثالث",
            title_en="Third",
            status="paused",
            starts_at=today,
            ends_at=today + timedelta(days=7),
        )
        admin = APIClient()
        admin.force_authenticate(self.founder)
        # Activating 3rd ad via PATCH must hit MAX_ACTIVE_ADS_REACHED (409)
        res_cap = admin.patch(f"/api/v1/admin/ads/{third.pk}", {"status": "active"}, format="json")
        self.assertEqual(res_cap.status_code, 409)
        # javascript: URL and negative paid_amount_sdg must be rejected (400)
        res_js = admin.patch(
            f"/api/v1/admin/ads/{third.pk}", {"image_url": "javascript:alert(1)"}, format="json"
        )
        self.assertEqual(res_js.status_code, 400)
        res_neg = admin.patch(
            f"/api/v1/admin/ads/{third.pk}", {"paid_amount_sdg": "-50.00"}, format="json"
        )
        self.assertEqual(res_neg.status_code, 400)

    def test_per_account_login_lockout_and_visitor_query_param_ignored(self):
        from django.core.cache import cache

        cache.clear()
        client = APIClient()
        # 8 failed login attempts lock out the target account regardless of IP rotation
        for idx in range(8):
            res = client.post(
                "/api/v1/auth/login",
                {"phone": "+249912340001", "password": "WrongPassword!"},
                format="json",
                REMOTE_ADDR=f"198.51.100.{idx + 1}",
            )
            self.assertEqual(res.status_code, 401)
        locked = client.post(
            "/api/v1/auth/login",
            {"phone": "+249912340001", "password": "OwnerPass42!"},
            format="json",
            REMOTE_ADDR="198.51.100.99",
        )
        self.assertEqual(locked.status_code, 429)
        cache.clear()

        # Query-string ?visitor_id= must not authenticate guest push token registration
        guest = APIClient()
        q_res = guest.post(
            "/api/v1/me/push-token?visitor_id=leaked-in-url-123",
            {"token": "fcm-query-leak-token-123456", "platform": "android"},
            format="json",
        )
        self.assertEqual(q_res.status_code, 401)

    def test_web_browser_does_not_receive_session_token_header_but_capacitor_does(self):
        from django.core.cache import cache

        cache.clear()
        web_client = APIClient()
        login_res = web_client.post(
            "/api/v1/auth/login",
            {"phone": "+249912340001", "password": "OwnerPass42!"},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200, login_res.content)
        self.assertNotIn("X-Session-Token", login_res)

        me_web = web_client.get("/api/v1/me")
        self.assertEqual(me_web.status_code, 200)
        self.assertNotIn("X-Session-Token", me_web)

        me_cap = web_client.get("/api/v1/me", HTTP_X_CLIENT_PLATFORM="capacitor")
        self.assertEqual(me_cap.status_code, 200)
        session_token = me_cap.get("X-Session-Token")
        self.assertTrue(session_token)

        # Native client can resume the same session using X-Session-Token without cookies
        resumed = APIClient().get("/api/v1/me", HTTP_X_SESSION_TOKEN=session_token)
        self.assertEqual(resumed.status_code, 200)
        self.assertEqual(resumed.data["data"]["phone"], "+249912340001")
        self.assertEqual(resumed.get("X-Session-Token"), session_token)
