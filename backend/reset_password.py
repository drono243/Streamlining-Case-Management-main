"""Secure administrative CLI command to reset a user's password in CaseMate AI.

Usage:
    python reset_password.py --email admin@casemate.ai
    python reset_password.py admin@casemate.ai

Security characteristics:
    - Prompts interactively with getpass (characters hidden from screen/terminal logs)
    - Enforces confirmation matching and minimum length rules
    - Uses the exact bcrypt implementation (rounds=12) from app.auth.hash_password
    - Updates only the hashed_password column of the targeted user
    - Never logs, prints, or stores the plaintext password
    - Exits with non-zero status on validation or database failures
"""

import sys
import getpass
import argparse
from pathlib import Path

# Add backend directory to path if executed standalone
BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from app.database import SessionLocal
from app.models.user import User
from app.auth import hash_password, verify_password


def _prompt_password(prompt: str) -> str:
    """Prompts for password using getpass if interactive, or sys.stdin if piped."""
    if sys.stdin.isatty():
        return getpass.getpass(prompt)
    else:
        # Non-interactive / piped execution fallback
        sys.stderr.write(prompt)
        sys.stderr.flush()
        line = sys.stdin.readline()
        if not line:
            return ""
        return line.rstrip("\r\n")


def reset_password(email: str) -> bool:
    email_clean = email.strip().lower()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email_clean).first()
        if not user:
            print(f"[!] Error: No user account found with email '{email_clean}'.", file=sys.stderr)
            return False

        print(f"[*] Account located: {user.full_name} ({user.email}) - Role: {user.role}")
        
        # Secure prompt without echoing
        pwd1 = _prompt_password("Enter new password: ")
        if len(pwd1) < 8:
            print("[!] Error: Password must be at least 8 characters in length.", file=sys.stderr)
            return False

        pwd2 = _prompt_password("Confirm new password: ")
        if pwd1 != pwd2:
            print("[!] Error: Passwords do not match. Aborting.", file=sys.stderr)
            return False

        # Generate fresh bcrypt hash
        new_hash = hash_password(pwd1)

        # Update targeted record
        user.hashed_password = new_hash
        db.commit()

        # Sanity verification against newly committed hash
        db.refresh(user)
        if not verify_password(pwd1, user.hashed_password):
            print("[!] Critical: Hash verification check failed after commit.", file=sys.stderr)
            return False

        print(f"[+] Success: Password for user '{email_clean}' has been updated securely.")
        return True
    except Exception as e:
        db.rollback()
        print(f"[!] Database error encountered: {e}", file=sys.stderr)
        return False
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser(
        description="Secure CaseMate AI User Password Reset CLI"
    )
    parser.add_argument(
        "email_pos",
        nargs="?",
        default=None,
        help="Target user email address (optional positional argument)",
    )
    parser.add_argument(
        "--email",
        "-e",
        dest="email_opt",
        default=None,
        help="Target user email address",
    )

    args = parser.parse_args()
    target_email = args.email_opt or args.email_pos

    if not target_email:
        target_email = input("Target user email [admin@casemate.ai]: ").strip()
        if not target_email:
            target_email = "admin@casemate.ai"

    success = reset_password(target_email)
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()
