from core.common.domain import require, require_actor


def require_admin(actor, permission, lock=False):
    require_actor(actor)
    if actor.is_superuser:
        return
    # A Django staff flag alone grants no business permission.
    from .models import RoleAssignment, AdminRole

    assignment = RoleAssignment.objects.filter(user=actor).first()
    require(assignment is not None, "FORBIDDEN", 403)
    if lock:
        role = (
            AdminRole.objects.select_for_update().filter(pk=assignment.role_id).first()
        )
        assignment = (
            RoleAssignment.objects.select_for_update()
            .filter(user=actor, role_id=assignment.role_id)
            .first()
        )
    else:
        role = AdminRole.objects.filter(pk=assignment.role_id).first()
    require(assignment and role and permission in role.permissions, "FORBIDDEN", 403)


def admin_role_info(actor):
    """Return founder flag, role name, and granted admin permission list for actor."""
    if not actor or not getattr(actor, "is_authenticated", False):
        return {"is_founder": False, "admin_role_name": "", "admin_permissions": []}
    from .policy import PERMISSIONS

    if actor.is_superuser:
        return {
            "is_founder": True,
            "admin_role_name": "Founder",
            "admin_permissions": list(PERMISSIONS),
        }
    from .models import RoleAssignment

    assignment = (
        RoleAssignment.objects.select_related("role").filter(user=actor).first()
    )
    if assignment and assignment.role:
        return {
            "is_founder": False,
            "admin_role_name": assignment.role.name,
            "admin_permissions": list(assignment.role.permissions or []),
        }
    return {"is_founder": False, "admin_role_name": "", "admin_permissions": []}
