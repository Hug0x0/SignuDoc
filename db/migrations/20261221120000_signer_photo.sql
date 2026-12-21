-- A live photo of the signer before signing (issue #354).
--
-- * signers.require_photo: the sender asks this signer to take a photo of
--   themselves with their device's camera before they can sign. Off by
--   default.
-- * signers.photo_*: the photo the signer took, at most one per signer. A
--   retake replaces it; the replaced file is queued for deletion in the
--   same transaction (pending_file_deletions). The file sits under the
--   envelope's folder and is deleted with the envelope, by the retention
--   period, a scheduled deletion, a signer's erasure request or an account
--   purge, like drawn signatures.
--   - photo_face_check: what the signer's browser could check, never more:
--     'face_detected' when its face detector found exactly one face, or
--     'face_check_unavailable' when the browser has no face detector. The
--     server cannot check the face itself.
--   - photo_motion_detected: the browser saw the picture change between two
--     frames about a second apart, which a blank screen or a still image
--     held to the camera would not.
-- * audit_events: 'photo_captured' for each photo taken, with its SHA-256,
--   so the certificate can say when it was taken and which file it was.
--
-- A copy of the app from before this migration ignores require_photo and
-- lets such a signer sign without a photo.

alter table public.signers
  add column if not exists require_photo boolean not null default false,
  add column if not exists photo_key text,
  add column if not exists photo_sha256 text
    check (photo_sha256 is null or length(photo_sha256) = 64),
  add column if not exists photo_taken_at bigint,
  add column if not exists photo_face_check text
    check (
      photo_face_check is null
      or photo_face_check in ('face_detected', 'face_check_unavailable')
    ),
  add column if not exists photo_motion_detected boolean;

alter table public.audit_events
  drop constraint if exists audit_events_event_check;

alter table public.audit_events
  add constraint audit_events_event_check
    check (event in (
      'created',
      'sent',
      'viewed',
      'consented',
      'verified',
      'verification_failed',
      'signed',
      'declined',
      'reminded_manual',
      'email_sent',
      'completed',
      'voided',
      'deadline_changed',
      'expired',
      'reminded_auto',
      'reauthentication_failed',
      'copied',
      'signer_corrected',
      'approved',
      'rejected',
      'photo_captured'
    ));
