"""Firebase Cloud Messaging (FCM) push delivery for closed/background mobile clients."""

import logging
import os
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from core.common.domain import require
from .models import DevicePushToken

logger = logging.getLogger(__name__)

_firebase_app = None


def _get_firebase_app():
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app
    creds_path = getattr(settings, "FIREBASE_CREDENTIALS_FILE", "") or ""
    if not creds_path or not os.path.isfile(creds_path):
        return None
    try:
        import firebase_admin
        from firebase_admin import credentials

        if firebase_admin._apps:
            _firebase_app = firebase_admin.get_app()
        else:
            cred = credentials.Certificate(creds_path)
            _firebase_app = firebase_admin.initialize_app(cred)
        return _firebase_app
    except Exception as exc:
        logger.warning("Firebase Admin init failed: %s", exc)
        return None


@transaction.atomic
def register_push_token(actor, data, visitor_id=""):
    token = (data.get("token") or "").strip()
    require(len(token) >= 10, "INVALID_TOKEN", 400)
    platform = (data.get("platform") or "android").strip()[:16] or "android"
    user = actor if (actor is not None and actor.is_authenticated) else None
    vid = "" if user is not None else (visitor_id or "").strip()[:64]
    require(user is not None or bool(vid), "UNAUTHORIZED", 401)

    existing = DevicePushToken.objects.select_for_update().filter(token=token).first()
    if existing is not None:
        # Prevent unauthenticated callers or other users from hijacking an owned device token
        if existing.user_id is not None and (user is None or existing.user_id != user.pk):
            require(False, "FORBIDDEN", 403)
        if existing.user_id is None and user is None and existing.visitor_id and existing.visitor_id != vid:
            require(False, "FORBIDDEN", 403)
        existing.user = user
        existing.visitor_id = vid
        existing.platform = platform
        existing.save(update_fields=["user", "visitor_id", "platform", "updated_at"])
        return {"registered": True}

    DevicePushToken.objects.create(
        token=token,
        user=user,
        visitor_id=vid,
        platform=platform,
    )
    return {"registered": True}


@transaction.atomic
def unregister_push_token(token):
    clean = (token or "").strip()
    if clean:
        DevicePushToken.objects.filter(token=clean).delete()
    return {"deleted": True}


def _deliver_fcm_multicast(tokens, title, body, data_payload):
    if not tokens:
        return
    app = _get_firebase_app()
    if app is None:
        return
    try:
        from firebase_admin import messaging

        msg = messaging.MulticastMessage(
            tokens=tokens,
            notification=messaging.Notification(
                title=title[:120],
                body=body[:240],
            ),
            data={str(k): str(v) for k, v in (data_payload or {}).items() if v is not None},
            android=messaging.AndroidConfig(
                priority="high",
                notification=messaging.AndroidNotification(
                    channel_id="mobiely_messages",
                    icon="ic_stat_mobiely",
                    color="#0E7490",
                    sound="default",
                ),
            ),
        )
        batch_resp = messaging.send_each_for_multicast(msg, app=app)
        if batch_resp.failure_count > 0:
            stale_tokens = []
            for idx, resp in enumerate(batch_resp.responses):
                if not resp.success and resp.exception is not None:
                    code = getattr(resp.exception, "code", "") or ""
                    if "UNREGISTERED" in str(code).upper() or "NOT_FOUND" in str(code).upper():
                        stale_tokens.append(tokens[idx])
            if stale_tokens:
                DevicePushToken.objects.filter(token__in=stale_tokens).delete()
    except Exception as exc:
        logger.warning("FCM multicast delivery failed: %s", exc)


def schedule_push_to_recipients(
    *,
    user_ids=None,
    visitor_ids=None,
    title="",
    body="",
    data=None,
):
    q = Q()
    uid_list = [u for u in (user_ids or []) if u]
    vid_list = [v for v in (visitor_ids or []) if v]
    if uid_list:
        q |= Q(user_id__in=uid_list)
    if vid_list:
        q |= Q(user__isnull=True, visitor_id__in=vid_list)
    if not uid_list and not vid_list:
        return

    tokens = list(
        DevicePushToken.objects.filter(q).values_list("token", flat=True).distinct()
    )
    if not tokens:
        return

    transaction.on_commit(
        lambda: _deliver_fcm_multicast(tokens, title, body, data or {})
    )
