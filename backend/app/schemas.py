"""Pydantic models: the shape of request bodies and responses."""
from datetime import datetime
from typing import Annotated, Any, Dict, List, Literal, Optional

from pydantic import AfterValidator, BaseModel, EmailStr, Field

from app.core.phone import normalize_lebanese_phone, optional_lebanese_phone


def _fits_bcrypt(password: str) -> str:
    # bcrypt only reads the first 72 bytes and the library refuses longer
    # input (the signup used to crash with a 500).
    if len(password.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 characters")
    return password


# Any password a person sets (signup, change, reset).
NewPassword = Annotated[str, Field(min_length=6), AfterValidator(_fits_bcrypt)]

# Length limits on what people type: without them a 100,000-character
# name or a 2 MB contact message was stored (and emailed) as is.
Name = Annotated[str, Field(min_length=1, max_length=100)]
OptName = Annotated[Optional[str], Field(default=None, max_length=100)]
# A Lebanese number (delivery is in Lebanon only), stored as 8 digits.
Phone = Annotated[str, Field(min_length=1, max_length=40), AfterValidator(normalize_lebanese_phone)]
OptPhone = Annotated[Optional[str], Field(default=None, max_length=40), AfterValidator(optional_lebanese_phone)]
Line = Annotated[str, Field(min_length=1, max_length=200)]
OptLine = Annotated[Optional[str], Field(default=None, max_length=200)]
OptNote = Annotated[Optional[str], Field(default=None, max_length=500)]
Token = Annotated[str, Field(max_length=4096)]
Id = Annotated[str, Field(max_length=100)]
# The most pages an album can have: the largest tier (150) plus a margin
# for a few pages added by hand in the editor.
MAX_ALBUM_PAGES = 160


# ---------- Models ----------
class SignupInput(BaseModel):
    email: EmailStr
    password: NewPassword
    name: Name
    # The site's language at signup: the confirmation link opens the home
    # page in it.
    lang: Literal["en", "fr"] = "en"

class LoginInput(BaseModel):
    email: EmailStr
    password: Annotated[str, Field(max_length=200)]

class UserOut(BaseModel):
    id: str
    email: str
    name: str
    phone: Optional[str] = None
    street: Optional[str] = None
    building: Optional[str] = None
    city: Optional[str] = None
    additional_info: Optional[str] = None
    # Computed from ADMIN_EMAIL, never stored — lets the frontend show/hide
    # the admin nav link without hardcoding the admin's address a second
    # time in frontend code (which would just be one more place for it to
    # drift out of sync with the real check, which always lives server-side
    # in require_admin regardless of what this flag says).
    is_admin: bool = False
    # True for every account that either doesn't need verification at all
    # (Google/Apple sign-in, or any account created before this feature
    # existed) or has already clicked its link — only a brand-new classic
    # signup starts out False. The frontend uses this to decide whether to
    # show the "check your inbox" screen instead of the dashboard; the
    # actual enforcement lives server-side in get_current_user regardless
    # of what the frontend does with this flag.
    email_verified: bool = True
    # False for Google/Apple accounts: deleting the account then doesn't
    # ask for a password.
    has_password: bool = True

class ProfileUpdate(BaseModel):
    name: OptName
    phone: OptPhone
    street: OptLine
    building: OptLine
    city: OptName
    additional_info: OptNote

class DeleteAccountInput(BaseModel):
    password: Optional[Annotated[str, Field(max_length=200)]] = None

class ChangePasswordInput(BaseModel):
    current_password: Annotated[str, Field(max_length=200)]
    new_password: NewPassword

class ContactInput(BaseModel):
    name: Name
    email: EmailStr
    subject: Line
    message: str = Field(min_length=1, max_length=5000)

class ShippingAddress(BaseModel):
    full_name: Name
    phone: Phone
    street: Line
    building: OptLine
    city: Name
    # The courier's (Wakilni's) area name, e.g. "Hamra".
    area: OptLine = None
    additional_info: OptNote
    # Delivery is in Lebanon only: always "Lebanon" (filled in, not editable).
    country: Literal["Lebanon"] = "Lebanon"

class OrderCreate(BaseModel):
    album_id: Id
    # "print": the printed book, delivered. "digital": the album as a PDF
    # to download, no address needed.
    kind: Literal["print", "digital"] = "print"
    quantity: int = Field(default=1, ge=1, le=20)
    shipping_address: Optional[ShippingAddress] = None
    # The version of the terms of sale the customer ticked "I accept" for.
    accepted_terms_version: str = Field(default="", max_length=20)

class CartItemInput(BaseModel):
    album_id: Id
    kind: Literal["print", "digital"] = "print"
    quantity: int = Field(default=1, ge=1, le=20)

class CartQuantityInput(BaseModel):
    quantity: int = Field(ge=1, le=20)

class GiftCardInput(BaseModel):
    size: Literal["A4", "A5"] = "A4"
    page_tier: int = Field(default=50, ge=1, le=MAX_ALBUM_PAGES)  # one of PAGE_TIERS
    recipient_name: str = Field(default="", max_length=60)
    message: str = Field(default="", max_length=300)
    from_name: str = Field(default="", max_length=60)
    lang: Literal["en", "fr"] = "en"

class GiftCodeInput(BaseModel):
    code: str = Field(min_length=4, max_length=40)

class PromoCodeInput(BaseModel):
    code: str = Field(min_length=3, max_length=30)
    percent: int = Field(ge=1, le=100)
    # The last day it works (in Lebanon), "YYYY-MM-DD"; none: no end.
    ends_on: Optional[str] = Field(default=None, pattern=r"^(\d{4}-\d{2}-\d{2})?$")

class PromoCodeUpdate(BaseModel):
    active: Optional[bool] = None
    ends_on: Optional[str] = Field(default=None, pattern=r"^(\d{4}-\d{2}-\d{2})?$")

class PromoApplyInput(BaseModel):
    code: str = Field(min_length=1, max_length=40)

class CheckoutInput(BaseModel):
    # Needed when the cart holds a printed album.
    shipping_address: Optional[ShippingAddress] = None
    accepted_terms_version: str = Field(default="", max_length=20)
    # "cod": cash on delivery (printed albums only); "whish": Whish Pay.
    # None: Whish when the cart holds a gift card or a PDF, otherwise cod.
    payment_method: Optional[Literal["cod", "whish", "card"]] = None
    # The site's language: the card form's, and the order emails'.
    lang: Literal["en", "fr"] = "en"

class AuthResponse(BaseModel):
    token: str
    user: UserOut

class ForgotPasswordInput(BaseModel):
    email: EmailStr
    lang: Optional[Literal["en", "fr"]] = None  # the site's language: the email's one

class ResetPasswordInput(BaseModel):
    token: Token
    new_password: NewPassword

class GoogleAuthInput(BaseModel):
    credential: Token  # ID token from Google Identity Services
    lang: Literal["en", "fr"] = "en"  # the site's language: the emails' one

class AppleAuthInput(BaseModel):
    id_token: Token
    name: OptName  # Apple only ever sends the name on first authorization
    lang: Literal["en", "fr"] = "en"

class AlbumCreate(BaseModel):
    title: str = Field(default="Untitled", max_length=200)
    country: str = Field(default="", max_length=100)
    year: int = Field(default_factory=lambda: datetime.now().year, ge=1900, le=2200)
    cover_template_id: str = Field(default="default", max_length=100)
    cover: Optional[Dict[str, Any]] = None
    size: str = Field(default="A4", max_length=10)  # A4 or A5
    orientation: str = Field(default="portrait", max_length=20)  # portrait or landscape
    target_pages: int = Field(default=50, ge=1, le=MAX_ALBUM_PAGES)  # one of PAGE_TIERS
    # The site's current UI language (see i18n.js on the frontend) at the
    # moment of creation: the language of the title page's pre-filled hint
    # (see make_title_page) and of the reminder emails about this album
    # (see services/reminders.py). The person can still freely edit or
    # delete the hint afterward regardless of language.
    lang: str = Field(default="en", max_length=10)

class AlbumUpdate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    country: Optional[str] = Field(default=None, max_length=100)
    year: Optional[int] = Field(default=None, ge=1900, le=2200)
    cover_template_id: Optional[str] = Field(default=None, max_length=100)
    size: Optional[str] = Field(default=None, max_length=10)
    orientation: Optional[str] = Field(default=None, max_length=20)
    target_pages: Optional[int] = Field(default=None, ge=1, le=MAX_ALBUM_PAGES)
    # Pages people add by hand can go past target_pages.
    pages: Optional[List[Dict[str, Any]]] = Field(default=None, max_length=MAX_ALBUM_PAGES + 100)
    cover: Optional[Dict[str, Any]] = None
    # The album's version the editor's changes were made on (see
    # update_album): a save made on an older one is refused, not applied.
    base_version: Optional[int] = Field(default=None, ge=0)
    # No status or cover_image_path: only the server sets them. A client
    # able to write cover_image_path could point it at another customer's
    # file and read it through the cover image endpoint. Unknown fields in
    # the request are ignored.

class MobileUploadSessionOut(BaseModel):
    token: str
    upload_url: str
    expires_at: str

class MobileUploadStatusInput(BaseModel):
    uploading: bool

class CoverSilhouetteInput(BaseModel):
    storage_path: str = Field(max_length=400)  # the cover photo (a cover asset)
    color: str = Field(max_length=9)

class MobileUploadSessionInput(BaseModel):
    # "cover": the phone sends one image for the cover, not photos for the album.
    purpose: Literal["photos", "cover"] = "photos"

# ---------- Google Photos import (Photos Picker API) ----------
class GooglePhotosImportInput(BaseModel):
    access_token: Token
    items: List[Dict[str, Any]] = Field(max_length=100)  # one batch of raw mediaItems from the Photos Picker API — the frontend now fetches the full selection itself and sends it here in small batches (same shape as regular multi-photo upload), instead of handing over a session_id and making the backend do everything (originals, potentially hundreds of them) inside a single background task. A background task only gets a fraction of its normal CPU once Cloud Run's request-based billing considers the request "done" — which made large imports far slower than an equivalent active request. Small batches processed as ordinary active requests never hit that throttling, exactly like regular device uploads already didn't.

class RepackPagesInput(BaseModel):
    target_pages: int = Field(gt=0, le=MAX_ALBUM_PAGES)
    keep_first_pages: int = Field(ge=0, default=0, le=MAX_ALBUM_PAGES)  # e.g. 40 — pages the person already hand-edited and doesn't want touched

class PagesFromPhotosInput(BaseModel):
    photo_ids: List[str] = Field(min_length=1, max_length=600)  # in the order chosen


class OrderFeedbackInput(BaseModel):
    comment: str = Field(min_length=1, max_length=2000)

class OrderStatusUpdate(BaseModel):
    status: str = Field(max_length=40)
    tracking_number: OptLine
