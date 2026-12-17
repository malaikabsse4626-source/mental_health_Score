import logging
import smtplib
from email.message import EmailMessage

from . import config

log = logging.getLogger("app")


def send_reset_email(to: str, link: str) -> None:
    """Sends the reset link. Without SMTP settings the link goes to the server log (owner only)."""
    if not config.SMTP_HOST:
        log.warning("SMTP is not configured. Password reset link for %s: %s", to, link)
        return
    msg = EmailMessage()
    msg["Subject"] = "Reset your password"
    msg["From"] = config.MAIL_FROM
    msg["To"] = to
    msg.set_content(
        "Someone asked to reset the password for this account.\n\n"
        f"Open this link within {config.RESET_TOKEN_MINUTES} minutes to choose a new one:\n{link}\n\n"
        "If this was not you, ignore this email. Your password stays the same."
    )
    try:
        with smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORT, timeout=10) as s:
            s.starttls()
            if config.SMTP_USER:
                s.login(config.SMTP_USER, config.SMTP_PASSWORD)
            s.send_message(msg)
    except Exception:  # never reveal to the caller whether an address exists
        log.exception("Could not send the reset email")
