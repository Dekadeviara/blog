package service

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/smtp"
	"os"
	"strconv"
	"strings"
	"time"

	"blog-backend/internal/model"
)

type EmailMessage struct {
	To      string
	Subject string
	HTML    string
}

func getEmailSecret() []byte {
	for _, key := range []string{"AUTH_SECRET", "JWT_SECRET", "RESEND_API_KEY", "DATABASE_URL"} {
		if v := strings.TrimSpace(os.Getenv(key)); v != "" {
			return []byte("polindra-email:" + v)
		}
	}
	return []byte("polindra-email:default-dev-secret")
}

func GetSiteBaseURL() string {
	if u := strings.TrimSpace(os.Getenv("SITE_URL")); u != "" {
		return strings.TrimRight(u, "/")
	}
	return "https://www.sardeka.my.id"
}

func getEmailFrom() string {
	if f := strings.TrimSpace(os.Getenv("EMAIL_FROM")); f != "" {
		return f
	}
	if smtpUser := strings.TrimSpace(os.Getenv("SMTP_USER")); smtpUser != "" && strings.TrimSpace(os.Getenv("RESEND_API_KEY")) == "" {
		return fmt.Sprintf("Polindra Blog <%s>", smtpUser)
	}
	return "Polindra Blog <noreply@sardeka.my.id>"
}

func IsEmailConfigured() bool {
	if strings.TrimSpace(os.Getenv("RESEND_API_KEY")) != "" {
		return true
	}
	return strings.TrimSpace(os.Getenv("SMTP_USER")) != "" && strings.TrimSpace(os.Getenv("SMTP_PASS")) != ""
}

func SendEmail(ctx context.Context, msg EmailMessage) error {
	if strings.TrimSpace(msg.To) == "" {
		return errors.New("alamat email tujuan kosong")
	}
	if apiKey := strings.TrimSpace(os.Getenv("RESEND_API_KEY")); apiKey != "" {
		return sendViaResend(ctx, apiKey, msg)
	}
	if strings.TrimSpace(os.Getenv("SMTP_USER")) != "" && strings.TrimSpace(os.Getenv("SMTP_PASS")) != "" {
		return sendViaSMTP(msg)
	}
	return errors.New("layanan email belum dikonfigurasi (atur RESEND_API_KEY atau SMTP_USER & SMTP_PASS)")
}

func SendBatchEmails(ctx context.Context, msgs []EmailMessage) error {
	if len(msgs) == 0 {
		return nil
	}
	if apiKey := strings.TrimSpace(os.Getenv("RESEND_API_KEY")); apiKey != "" {
		from := getEmailFrom()
		replyTo := strings.TrimSpace(os.Getenv("EMAIL_REPLY_TO"))
		client := &http.Client{Timeout: 6 * time.Second}
		for start := 0; start < len(msgs); start += 100 {
			end := start + 100
			if end > len(msgs) {
				end = len(msgs)
			}
			batchPayload := make([]map[string]interface{}, 0, end-start)
			for _, m := range msgs[start:end] {
				item := map[string]interface{}{
					"from":    from,
					"to":      []string{m.To},
					"subject": m.Subject,
					"html":    m.HTML,
				}
				if replyTo != "" {
					item["reply_to"] = replyTo
				}
				batchPayload = append(batchPayload, item)
			}
			bodyBytes, _ := json.Marshal(batchPayload)
			req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails/batch", bytes.NewReader(bodyBytes))
			if err != nil {
				return err
			}
			req.Header.Set("Authorization", "Bearer "+apiKey)
			req.Header.Set("Content-Type", "application/json")
			resp, err := client.Do(req)
			if err != nil {
				return err
			}
			_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 8192))
			resp.Body.Close()
			if resp.StatusCode >= 400 {
				return fmt.Errorf("resend batch error: status %d", resp.StatusCode)
			}
		}
		return nil
	}

	var firstErr error
	for _, m := range msgs {
		if err := sendViaSMTP(m); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

func sendViaResend(ctx context.Context, apiKey string, msg EmailMessage) error {
	payload := map[string]interface{}{
		"from":    getEmailFrom(),
		"to":      []string{msg.To},
		"subject": msg.Subject,
		"html":    msg.HTML,
	}
	if replyTo := strings.TrimSpace(os.Getenv("EMAIL_REPLY_TO")); replyTo != "" {
		payload["reply_to"] = replyTo
	}
	raw, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 6 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("gagal menghubungi Resend: %w", err)
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode >= 400 {
		return fmt.Errorf("gagal mengirim email (%d): %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}
	return nil
}

func sendViaSMTP(msg EmailMessage) error {
	host := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	if host == "" {
		host = "smtp.gmail.com"
	}
	port := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	if port == "" {
		port = "587"
	}
	user := strings.TrimSpace(os.Getenv("SMTP_USER"))
	pass := strings.TrimSpace(os.Getenv("SMTP_PASS"))

	headers := []string{
		"From: " + getEmailFrom(),
		"To: " + msg.To,
		"Subject: " + msg.Subject,
		"MIME-Version: 1.0",
		"Content-Type: text/html; charset=\"UTF-8\"",
	}
	body := strings.Join(headers, "\r\n") + "\r\n\r\n" + msg.HTML
	auth := smtp.PlainAuth("", user, pass, host)
	return smtp.SendMail(host+":"+port, auth, user, []string{msg.To}, []byte(body))
}

func SignUnsubscribeToken(email string) string {
	mac := hmac.New(sha256.New, getEmailSecret())
	mac.Write([]byte("unsub:" + strings.ToLower(strings.TrimSpace(email))))
	return hex.EncodeToString(mac.Sum(nil))[:24]
}

func VerifyUnsubscribeToken(email, token string) bool {
	expected := SignUnsubscribeToken(email)
	return hmac.Equal([]byte(expected), []byte(strings.TrimSpace(token)))
}

func CreateResetChallenge(email, passwordHash, otp string, expUnix int64) string {
	cleanEmail := strings.ToLower(strings.TrimSpace(email))
	mac := hmac.New(sha256.New, getEmailSecret())
	mac.Write([]byte(fmt.Sprintf("reset:%s:%d:%s:%s", cleanEmail, expUnix, otp, passwordHash)))
	sig := hex.EncodeToString(mac.Sum(nil))
	raw := fmt.Sprintf("%s|%d|%s", cleanEmail, expUnix, sig)
	return base64.RawURLEncoding.EncodeToString([]byte(raw))
}

func VerifyResetChallenge(challenge, email, passwordHash, otp string) error {
	decoded, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(challenge))
	if err != nil {
		return errors.New("sesi reset password tidak valid")
	}
	parts := strings.Split(string(decoded), "|")
	if len(parts) != 3 {
		return errors.New("sesi reset password tidak valid")
	}
	cleanEmail := strings.ToLower(strings.TrimSpace(email))
	if parts[0] != cleanEmail {
		return errors.New("email tidak cocok dengan sesi reset password")
	}
	expUnix, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || time.Now().Unix() > expUnix {
		return errors.New("kode OTP sudah kedaluwarsa, silakan minta kode baru")
	}
	mac := hmac.New(sha256.New, getEmailSecret())
	mac.Write([]byte(fmt.Sprintf("reset:%s:%d:%s:%s", cleanEmail, expUnix, strings.TrimSpace(otp), passwordHash)))
	expectedSig := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(expectedSig), []byte(parts[2])) {
		return errors.New("kode OTP salah atau sudah digunakan")
	}
	return nil
}

func BuildWelcomeSubscriberHTML(siteURL, unsubscribeURL string) string {
	return fmt.Sprintf(`<!doctype html>
<html lang="id">
<body style="margin:0;padding:24px;background:#F9FAFB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#101828;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #EAECF0;border-radius:16px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#667085;text-transform:uppercase;">Polindra Blog</p>
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">Kamu sudah terdaftar di Notifikasi Artikel!</h1>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#475467;">
      Terima kasih sudah mengikuti update dari Polindra Blog. Setiap kali ada artikel baru yang terbit, kami akan langsung mengirimkan ringkasannya ke email kamu.
    </p>
    <a href="%s" style="display:inline-block;background:#0C111D;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:999px;">Baca Artikel Terbaru</a>
    <hr style="border:none;border-top:1px solid #EAECF0;margin:24px 0 16px;" />
    <p style="margin:0;font-size:12px;color:#98A2B3;">
      Tidak ingin menerima notifikasi lagi? <a href="%s" style="color:#475467;">Berhenti ikuti di sini</a>.
    </p>
  </div>
</body>
</html>`, html.EscapeString(siteURL), html.EscapeString(unsubscribeURL))
}

func BuildNewArticleHTML(art model.Article, articleURL, unsubscribeURL string) string {
	coverBlock := ""
	if strings.HasPrefix(art.CoverImage, "http://") || strings.HasPrefix(art.CoverImage, "https://") {
		coverBlock = fmt.Sprintf(`<img src="%s" alt="%s" style="width:100%%;max-height:260px;object-fit:cover;border-radius:12px;margin:0 0 16px;display:block;" />`,
			html.EscapeString(art.CoverImage), html.EscapeString(art.Title))
	}
	return fmt.Sprintf(`<!doctype html>
<html lang="id">
<body style="margin:0;padding:24px;background:#F9FAFB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#101828;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #EAECF0;border-radius:16px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#667085;text-transform:uppercase;">Artikel Baru • %s</p>
    %s
    <h1 style="margin:0 0 10px;font-size:21px;line-height:1.35;">%s</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475467;">%s</p>
    <a href="%s" style="display:inline-block;background:#0C111D;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:999px;">Baca Selengkapnya →</a>
    <hr style="border:none;border-top:1px solid #EAECF0;margin:24px 0 16px;" />
    <p style="margin:0;font-size:12px;color:#98A2B3;">
      Kamu menerima email ini karena mengikuti update Polindra Blog. <a href="%s" style="color:#475467;">Berhenti ikuti</a>.
    </p>
  </div>
</body>
</html>`,
		html.EscapeString(art.Category),
		coverBlock,
		html.EscapeString(art.Title),
		html.EscapeString(art.Summary),
		html.EscapeString(articleURL),
		html.EscapeString(unsubscribeURL),
	)
}

func BuildPasswordResetOTPHTML(userName, code string) string {
	displayName := strings.TrimSpace(userName)
	if displayName == "" {
		displayName = "Pembaca"
	}
	return fmt.Sprintf(`<!doctype html>
<html lang="id">
<body style="margin:0;padding:24px;background:#F9FAFB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#101828;">
  <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #EAECF0;border-radius:16px;padding:28px;">
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#667085;text-transform:uppercase;">Keamanan Akun • Polindra Blog</p>
    <h1 style="margin:0 0 10px;font-size:21px;line-height:1.35;">Kode Reset Password</h1>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#475467;">
      Halo %s, masukkan kode verifikasi 6 digit di bawah ini untuk mengatur ulang password akun Polindra Blog kamu. Kode berlaku selama <strong>15 menit</strong>.
    </p>
    <div style="background:#F2F4F7;border-radius:12px;padding:16px;text-align:center;font-size:30px;font-weight:800;letter-spacing:0.25em;color:#101828;font-family:monospace;margin:0 0 18px;">
      %s
    </div>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#667085;">
      Jika kamu tidak merasa meminta reset password, abaikan email ini. Password akun kamu tidak akan berubah.
    </p>
  </div>
</body>
</html>`, html.EscapeString(displayName), html.EscapeString(code))
}
