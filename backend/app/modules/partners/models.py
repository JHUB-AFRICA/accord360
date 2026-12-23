from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.timeutils import utc_now

class Partner(Base, TimestampMixin):
    __tablename__ = "partners"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(240), unique=True, index=True, nullable=False)
    sector: Mapped[str] = mapped_column(String(120), nullable=False)
    partner_type: Mapped[str] = mapped_column(String(120), default="Institution")
    # Set only for industry partners: ICT, Construction and so on.
    industry_domain: Mapped[str | None] = mapped_column(String(120), index=True, nullable=True)
    country: Mapped[str] = mapped_column(String(100), default="Kenya")
    # `country` is retained for legacy records/display. New classifications use
    # ISO-style codes and derive the human-readable geography below.
    country_code: Mapped[str | None] = mapped_column(String(2), index=True, nullable=True)
    region: Mapped[str | None] = mapped_column(String(80), index=True, nullable=True)
    sub_region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    contact_name: Mapped[str | None] = mapped_column(String(160))
    contact_email: Mapped[str | None] = mapped_column(String(200))
    legal_counterpart: Mapped[str | None] = mapped_column(String(200))
    liaison: Mapped[str | None] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(40), default="active")

    agreements: Mapped[list["Agreement"]] = relationship(back_populates="partner")
    review_events: Mapped[list["PartnerReviewEvent"]] = relationship(
        back_populates="partner", cascade="all, delete-orphan", order_by="PartnerReviewEvent.created_at.desc()"
    )

    @property
    def classification_complete(self) -> bool:
        return bool(self.country_code and self.region and self.partner_type not in {"", "Institution", "Unclassified"})


class PartnerReviewEvent(Base):
    __tablename__ = "partner_review_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    partner_id: Mapped[int] = mapped_column(ForeignKey("partners.id"), nullable=False, index=True)
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    old_status: Mapped[str | None] = mapped_column(String(40))
    new_status: Mapped[str] = mapped_column(String(40), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    partner: Mapped[Partner] = relationship(back_populates="review_events")
    reviewer: Mapped["User"] = relationship()


class RelationshipException(Base):
    __tablename__ = "relationship_exceptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    partner_id: Mapped[int] = mapped_column(ForeignKey("partners.id"), nullable=False, index=True)
    requester_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    agreement_instrument: Mapped[str] = mapped_column(String(120), nullable=False)
    department: Mapped[str] = mapped_column(String(180), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="requested", nullable=False, index=True)
    admin_comment: Mapped[str | None] = mapped_column(Text)
    director_comment: Mapped[str | None] = mapped_column(Text)
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_agreement_id: Mapped[int | None] = mapped_column(ForeignKey("agreements.id"), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    partner: Mapped["Partner"] = relationship(foreign_keys=[partner_id])
    requester: Mapped["User"] = relationship(foreign_keys=[requester_id])
    reviewed_by: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_id])


class PartnerClearanceRequest(Base):
    """Pre-draft collaboration intake, owned by Linkages until cleared."""
    __tablename__ = "partner_clearance_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    matched_partner_id: Mapped[int | None] = mapped_column(ForeignKey("partners.id"), nullable=True, index=True)
    requester_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    proposed_name: Mapped[str] = mapped_column(String(240), nullable=False)
    proposed_country: Mapped[str | None] = mapped_column(String(100))
    proposed_type: Mapped[str | None] = mapped_column(String(120))
    proposed_industry_domain: Mapped[str | None] = mapped_column(String(120))
    proposed_website: Mapped[str | None] = mapped_column(String(500))
    contact_name: Mapped[str | None] = mapped_column(String(160))
    contact_role: Mapped[str | None] = mapped_column(String(160))
    contact_email: Mapped[str | None] = mapped_column(String(200))
    aliases: Mapped[str | None] = mapped_column(Text)
    identity_evidence: Mapped[str | None] = mapped_column(Text)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    purpose: Mapped[str] = mapped_column(Text, nullable=False)
    proposed_instrument: Mapped[str | None] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(40), default="requested", nullable=False, index=True)
    admin_comment: Mapped[str | None] = mapped_column(Text)
    director_comment: Mapped[str | None] = mapped_column(Text)
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_agreement_id: Mapped[int | None] = mapped_column(ForeignKey("agreements.id"), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    matched_partner: Mapped["Partner | None"] = relationship(foreign_keys=[matched_partner_id])
    requester: Mapped["User"] = relationship(foreign_keys=[requester_id])
    reviewed_by: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_id])
    events: Mapped[list["PartnerClearanceEvent"]] = relationship(
        back_populates="clearance_request", cascade="all, delete-orphan", order_by="PartnerClearanceEvent.created_at.desc()"
    )


class PartnerClearanceEvent(Base):
    """Immutable, user-visible history for a partner clearance request."""
    __tablename__ = "partner_clearance_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    clearance_request_id: Mapped[int] = mapped_column(ForeignKey("partner_clearance_requests.id"), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    from_status: Mapped[str | None] = mapped_column(String(40))
    to_status: Mapped[str] = mapped_column(String(40), nullable=False)
    comment: Mapped[str | None] = mapped_column(Text)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    clearance_request: Mapped["PartnerClearanceRequest"] = relationship(back_populates="events")
    actor: Mapped["User"] = relationship(foreign_keys=[actor_id])
