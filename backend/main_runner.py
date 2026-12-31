import uvicorn
import os
import socket

if __name__ == "__main__":
    print("\n" + "=" * 60)
    print("  Let's Chat — Backend is starting")
    print("=" * 60)

    # Detect LAN IP
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        lan_ip = s.getsockname()[0]
        s.close()
    except Exception:
        lan_ip = "127.0.0.1"

    cert_file = "cert.pem"
    key_file = "key.pem"
    use_https = os.path.exists(cert_file) and os.path.exists(key_file)

    if use_https:
        print(f"  Local:    https://localhost:5000")
        print(f"  LAN:      https://{lan_ip}:5000")
        print(f"  → Open the frontend at https://{lan_ip}:5173")
    else:
        print(f"  Local:    http://localhost:5000")
        print(f"  LAN:      http://{lan_ip}:5000")
        print(f"  → Open the frontend at http://{lan_ip}:5173")
        print(f"  ⚠️  HTTPS certs not found (cert.pem, key.pem) — camera/mic won't work on phones")
    print("=" * 60 + "\n")

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=5000,
        reload=True,
        **(
            {"ssl_certfile": cert_file, "ssl_keyfile": key_file}
            if use_https
            else {}
        ),
    )