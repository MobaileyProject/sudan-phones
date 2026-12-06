"""Regression tests for verification document content_type/file_name and merchant daily_contacts."""

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from core.media.models import MediaAsset, VerificationDocument
from core.operations.models import AdminRole, RoleAssignment, StoreDailyMetrics
from core.stores.models import Membership, Store, Verification


class DashboardAndVerificationDocsRegressionTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.founder = User.objects.create_user(
            username="+249910099901",
            email="founder-reg@sudanphones.sd",
            password="Password123!",
            is_staff=True,
            is_superuser=True,
        )
        self.merchant_user = User.objects.create_user(
            username="+249910099902",
            email="merchant-reg@sudanphones.sd",
            password="Password123!",
        )
        self.store = Store.objects.create(
            owner=self.merchant_user,
            name="Regression Mobile Hub",
            city="khartoum",
            address="Al Qasr St",
            phone="+249910099902",
            whatsapp="+249910099902",
            status="verified",
        )
        Membership.objects.create(store=self.store, user=self.merchant_user, role="owner")

    @override_settings(
        MEDIA_STORAGE_BACKEND="core.media.storage.LocalDiskStorage",
        MEDIA_LOCAL_BASE_URL="http://testserver",
    )
    def test_admin_verification_documents_include_content_type_and_file_name(self):
        verification = Verification.objects.create(
            store=self.store,
            request_type="initial",
            status="pending_verification",
            profile={"name": self.store.name, "city": self.store.city, "address": self.store.address, "phone": self.store.phone, "whatsapp": self.store.whatsapp},
        )
        pdf_asset = MediaAsset.objects.create(
            store=self.store,
            purpose="verification",
            kind="commercial",
            content_type="application/pdf",
            size=128,
            sha256="a" * 64,
            upload_key="quarantine/1/doc.pdf",
            processed_key="evidence/1/doc.pdf",
            status="ready",
            expires_at=timezone.now() + timezone.timedelta(hours=1),
        )
        img_asset = MediaAsset.objects.create(
            store=self.store,
            purpose="verification",
            kind="id_front",
            content_type="image/jpeg",
            size=256,
            sha256="b" * 64,
            upload_key="quarantine/1/id.jpg",
            processed_key="evidence/1/id.jpg",
            status="ready",
            expires_at=timezone.now() + timezone.timedelta(hours=1),
        )
        VerificationDocument.objects.create(verification=verification, asset=pdf_asset)
        VerificationDocument.objects.create(verification=verification, asset=img_asset)

        client = APIClient()
        client.force_authenticate(user=self.founder)
        res = client.get(f"/api/v1/admin/verifications/{verification.pk}/documents")
        self.assertEqual(res.status_code, 200)
        by_kind = {d["kind"]: d for d in res.data["data"]}
        self.assertEqual(by_kind["commercial"]["content_type"], "application/pdf")
        self.assertEqual(by_kind["commercial"]["file_name"], "commercial.pdf")
        self.assertEqual(by_kind["id_front"]["content_type"], "image/jpeg")
        self.assertEqual(by_kind["id_front"]["file_name"], "id_front.jpg")

    def test_merchant_dashboard_includes_daily_contacts(self):
        today = timezone.localdate()
        StoreDailyMetrics.objects.create(
            store=self.store,
            day=today,
            views=19,
            contact_leads=7,
        )
        client = APIClient()
        client.force_authenticate(user=self.merchant_user)
        res = client.get("/api/v1/stores/me/dashboard")
        self.assertEqual(res.status_code, 200)
        data = res.data["data"]
        self.assertEqual(len(data["daily_views"]), 7)
        self.assertEqual(len(data["daily_contacts"]), 7)
        self.assertEqual(data["daily_views"][-1]["count"], 19)
        self.assertEqual(data["daily_contacts"][-1]["count"], 7)

    def test_auth_me_exposes_real_admin_permissions_for_founder_and_moderator(self):
        User = get_user_model()
        mod_user = User.objects.create_user(
            username="+249910099903",
            email="mod-reg@sudanphones.sd",
            password="Password123!",
            is_staff=True,
            is_superuser=False,
        )
        mod_role = AdminRole.objects.create(
            name="Operations Moderator",
            permissions=["moderate_listings", "verify_stores"],
        )
        RoleAssignment.objects.create(user=mod_user, role=mod_role)

        founder_client = APIClient()
        founder_client.force_authenticate(user=self.founder)
        f_res = founder_client.get("/api/v1/me")
        self.assertEqual(f_res.status_code, 200)
        self.assertTrue(f_res.data["data"]["is_founder"])
        self.assertEqual(f_res.data["data"]["admin_role_name"], "Founder")
        self.assertIn("moderate_listings", f_res.data["data"]["admin_permissions"])

        mod_client = APIClient()
        mod_client.force_authenticate(user=mod_user)
        m_res = mod_client.get("/api/v1/me")
        self.assertEqual(m_res.status_code, 200)
        self.assertFalse(m_res.data["data"]["is_founder"])
        self.assertEqual(m_res.data["data"]["admin_role_name"], "Operations Moderator")
        self.assertEqual(
            set(m_res.data["data"]["admin_permissions"]),
            {"moderate_listings", "verify_stores"},
        )
