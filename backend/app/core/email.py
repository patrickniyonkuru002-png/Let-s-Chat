import json
import smtplib
import urllib.error
import urllib.request
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from app.core.config import EMAIL_FROM, RESEND_API_KEY, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD

# How long codes are valid — keep in sync with auth.py
CODE_EXPIRY_SECONDS = 120


def _send(to_email: str, subject: str, text: str) -> None:
    """Send through Resend's HTTPS API, with SMTP available on paid Render plans."""
    if RESEND_API_KEY:
        sender = EMAIL_FROM or "onboarding@resend.dev"
        body = json.dumps({
            "from": sender,
            "to": [to_email],
            "subject": subject,
            "text": text,
        }).encode("utf-8")
        request = urllib.request.Request(
            "https://api.resend.com/emails",
            data=body,
            headers={
                "Authorization": f"Bearer {RESEND_API_KEY}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                if response.status < 200 or response.status >= 300:
                    raise RuntimeError(f"Email provider returned HTTP {response.status}")
            print(f"[email] Sent to {to_email}: {subject}")
            return
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            print(f"[email] Resend rejected message (HTTP {exc.code}): {detail}")
            raise RuntimeError("Email provider rejected the message") from exc
        except Exception as exc:
            print(f"[email] Resend delivery failed: {exc}")
            raise RuntimeError("Email delivery failed") from exc

    if not SMTP_USER or not SMTP_PASSWORD:
        raise RuntimeError("Set RESEND_API_KEY (recommended) or SMTP credentials")

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"Let's Chat <{SMTP_USER}>"
    msg["To"] = to_email
    msg["Reply-To"] = SMTP_USER

    msg.attach(MIMEText(text, "plain", "utf-8"))

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(msg)
        print(f"[email] Sent to {to_email}: {subject}")
    except Exception as e:
        print(f"[email] SMTP delivery failed: {e}")
        raise RuntimeError("Email delivery failed") from e


def send_signup_code(to_email: str, code: str) -> None:
    """Send the signup verification code."""
    subject = "Let's Chat — Verify Your Email"
    text = (
        "Hello,\n\n"
        "Welcome to Let's Chat! Please verify your email address to finish creating your account.\n\n"
        "Your verification code is:\n\n"
        f"{code}\n\n"
        f"This code expires in {CODE_EXPIRY_SECONDS} seconds.\n\n"
        "If you did not try to create a Let's Chat account, you can safely ignore this email.\n"
    )
    _send(to_email, subject, text)


def send_reset_code(to_email: str, code: str) -> None:
    """Send the password reset code via Gmail SMTP."""
    subject = "Let's Chat — Password Reset Code"
    text = (
        "Hello,\n\n"
        "We received a request to reset your Let's Chat password.\n\n"
        "Your verification code is:\n\n"
        f"{code}\n\n"
        f"This code expires in {CODE_EXPIRY_SECONDS} seconds.\n\n"
        "If you did not request a password reset, you can safely ignore this email.\n"
    )
    _send(to_email, subject, text)


def send_delete_code(to_email: str, code: str) -> None:
    """Send the account-deletion verification code via Gmail SMTP."""
    subject = "Let's Chat — Account Deletion Code"
    text = (
        "Hello,\n\n"
        "We received a request to delete your Let's Chat account.\n\n"
        "Your verification code is:\n\n"
        f"{code}\n\n"
        f"This code expires in {CODE_EXPIRY_SECONDS} seconds.\n\n"
        "If you did not request this, you can safely ignore this email.\n"
    )
    _send(to_email, subject, text)


def send_support_email(from_email: str, from_name: str, problem: str) -> None:
    """Forward a help/support message to the Let's Chat team."""
    subject = f"Let's Chat — Support request from {from_name}"
    text = (
        f"New support request from Let's Chat.\n\n"
        f"From: {from_name} <{from_email}>\n\n"
        f"Problem:\n{problem}\n"
    )
    # Send directly to the owner inbox (same SMTP, just different To)
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"Let's Chat <{SMTP_USER}>"
    msg["To"] = "letschatapp6@gmail.com"
    msg["Reply-To"] = from_email
    msg.attach(MIMEText(text, "plain", "utf-8"))

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(msg)
        print(f"[email] Support request sent from {from_email}")
    except Exception as e:
        print(f"[email] Failed to send support email: {e}")
