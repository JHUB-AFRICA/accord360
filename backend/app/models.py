"""Backward-compatible model exports from the feature modules."""

from app.modules.users.models import User
from app.modules.partners.models import Partner, PartnerReviewEvent, RelationshipException, PartnerClearanceRequest
from app.modules.agreements.models import Agreement, AgreementCommitteeMember, AgreementDrivePermission, AgreementVersion, ProgressSubmission, ProgressUpdate, ProgressWorkspace
from app.modules.workflows.models import AuditLog, Notification, WorkflowEvent
from app.modules.templates.models import Template, FieldDefinition
from app.modules.configuration.models import ConfigurationValue, ReferenceData

__all__ = [
    "Agreement",
    "AgreementCommitteeMember",
    "AgreementDrivePermission",
    "AgreementVersion",
    "ProgressUpdate",
    "ProgressWorkspace",
    "ProgressSubmission",
    "AuditLog",
    "Notification",
    "Partner",
    "PartnerReviewEvent",
    "RelationshipException",
    "PartnerClearanceRequest",
    "User",
    "WorkflowEvent",
    "Template",
    "FieldDefinition",
    "ConfigurationValue",
    "ReferenceData",
]
