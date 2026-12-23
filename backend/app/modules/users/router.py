from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from ...db.session import get_db
from ...deps import get_current_user, require_roles
from . import service
from .models import User
from .schemas import DemoSignupRequest, LoginRequest, TokenResponse, UserCreate, UserOut, UserUpdate

auth_router = APIRouter(prefix="/auth", tags=["Authentication"])


@auth_router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    token, user = service.authenticate_user(db, payload)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@auth_router.get("/config")
def auth_config(db: Session = Depends(get_db)):
    from app.core.config import settings
    from app.modules.configuration.service import list_schools

    # Sign-up happens before authentication, so the school list comes from here.
    return {"demo_signup_enabled": settings.allow_demo_signup, "schools": list_schools(db)}


@auth_router.post("/signup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: DemoSignupRequest, request: Request, db: Session = Depends(get_db)):
    token, user = service.signup_demo_user(db, payload, request)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@auth_router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user

router = APIRouter(prefix="/users", tags=["Users"])


# Linkages office management is available to both its operational Admin and
# Director; workflow transitions themselves remain constrained in the
# agreement service.
@router.get("", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("linkages_admin", "director_linkages")),
):
    return service.list_users(db)




@router.get("/researchers", response_model=list[UserOut])
def list_researchers(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("linkages_admin", "director_linkages", "me")),
    include_inactive: bool = False,
):
    return service.list_researchers(db, include_inactive=include_inactive)


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles("linkages_admin", "director_linkages")),
):
    return service.create_user(db, payload, request, actor)


@router.patch("/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles("linkages_admin", "director_linkages")),
):
    return service.update_user(db, user_id, payload, request, actor)

__all__ = ["auth_router", "router"]
