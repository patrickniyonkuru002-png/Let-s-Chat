import json
import urllib.error
import urllib.request
from app.core.config import BREVO_API_KEY, EMAIL_FROM, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD

# How long codes are valid — keep in sync with auth.py
CODE_EXPIRY_SECONDS = 120


def _send(to_email: str, subject: str, text: str) -> None:
    """Send through Brevo's HTTPS API (works on Render free tier)."""
    if BREVO_API_KEY:
        sender_email = EMAIL_FROM or SMTP_USER or "letschatapp6@gmail.com"
        body = json.dumps({
            "sender": {"name": "Let's Chat", "email": sender_email},
            "to": [{"email": to_email}],
            "subject": subject,
            "textContent": text,
        }).encode("utf-8")
        request = urllib.request.Request(
            "https://api.brevo.com/v3/smtp/email",
            data=body,
            headers={
                "api-key": BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                if response.status < 200 or response.status >= 300:
                    raise RuntimeError(f"Brevo returned HTTP {response.status}")
            print(f"[email] Sent to {to_email}: {subject}")
            return
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            print(f"[email] Brevo rejected message (HTTP {exc.code}): {detail}")
            raise RuntimeError("Email provider rejected the message") from exc
        except Exception as exc:
            print(f"[email] Brevo delivery failed: {exc}")
            raise RuntimeError("Email delivery failed") from exc

    if not SMTP_USER or not SMTP_PASSWORD:
        raise RuntimeError("Set BREVO_API_KEY (recommended) or SMTP credentials")

    # SMTP fallback (only works on paid Render plans)
    import smtplib
    from email.mime.multipart import MIMEMultipart
    from email.mime.text import MIMEText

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
    subject = f"Let's Chat — Support request from {from_name}"
    text = (
        f"New support request from Let's Chat.\n\n"
        f"From: {from_name} <{from_email}>\n\n"
        f"Problem:\n{problem}\n"
    )
    _send("letschatapp6@gmail.com", subject, text)