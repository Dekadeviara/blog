package service

import (
	"bytes"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"blog-backend/internal/store"
)

type MidtransClient struct {
	store      store.Store
	httpClient *http.Client
}

func NewMidtransClient(s store.Store) *MidtransClient {
	return &MidtransClient{
		store: s,
		httpClient: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

// CreateSnapTransaction membaca server key & mode environment langsung dari tabel `settings` database (BUKAN .env)
func (mc *MidtransClient) CreateSnapTransaction(orderID string, amount int64, sponsorName, email, phone, packageName string) (string, string, error) {
	return mc.CreateSnapTransactionWithItem(orderID, amount, sponsorName, email, phone, fmt.Sprintf("Sponsor Iklan: %s", packageName))
}

// CreateSnapTransactionWithItem membuat transaksi Midtrans Snap untuk item apa pun (iklan atau langganan member).
func (mc *MidtransClient) CreateSnapTransactionWithItem(orderID string, amount int64, customerName, email, phone, itemName string) (string, string, error) {
	cfg, err := mc.store.GetMidtransSettings()
	if err != nil {
		return "", "", fmt.Errorf("gagal membaca konfigurasi Midtrans dari database: %w", err)
	}
	serverKey := strings.TrimSpace(cfg.ServerKey)
	if serverKey == "" {
		return "", "", errors.New("server key Midtrans belum dikonfigurasi di database")
	}

	endpoint := "https://app.sandbox.midtrans.com/snap/v1/transactions"
	if cfg.IsProduction {
		endpoint = "https://app.midtrans.com/snap/v1/transactions"
	}

	cleanItem := strings.TrimSpace(itemName)
	if cleanItem == "" {
		cleanItem = orderID
	}
	runes := []rune(cleanItem)
	if len(runes) > 50 {
		cleanItem = string(runes[:50])
	}

	cust := map[string]interface{}{
		"first_name": strings.TrimSpace(customerName),
		"email":      strings.TrimSpace(email),
	}
	if strings.TrimSpace(phone) != "" {
		cust["phone"] = strings.TrimSpace(phone)
	}

	payload := map[string]interface{}{
		"transaction_details": map[string]interface{}{
			"order_id":     orderID,
			"gross_amount": amount,
		},
		"credit_card": map[string]interface{}{
			"secure": true,
		},
		"item_details": []map[string]interface{}{
			{
				"id":       orderID,
				"price":    amount,
				"quantity": 1,
				"name":     cleanItem,
			},
		},
		"customer_details": cust,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return "", "", err
	}

	req, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", "", err
	}

	authHeader := "Basic " + base64.StdEncoding.EncodeToString([]byte(serverKey+":"))
	req.Header.Set("Authorization", authHeader)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := mc.httpClient.Do(req)
	if err != nil {
		return "", "", fmt.Errorf("koneksi ke Midtrans gagal: %w", err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", "", err
	}

	var parsed struct {
		Token         string   `json:"token"`
		RedirectURL   string   `json:"redirect_url"`
		ErrorMessages []string `json:"error_messages"`
	}
	_ = json.Unmarshal(respBytes, &parsed)

	if resp.StatusCode < 200 || resp.StatusCode >= 300 || parsed.Token == "" {
		errMsg := strings.Join(parsed.ErrorMessages, "; ")
		if errMsg == "" {
			errMsg = string(respBytes)
		}
		return "", "", fmt.Errorf("Midtrans API error (%d): %s", resp.StatusCode, errMsg)
	}

	return parsed.Token, parsed.RedirectURL, nil
}

// CheckTransactionStatus mengambil status transaksi terbaru langsung dari Midtrans Core API (/v2/{order_id}/status).
func (mc *MidtransClient) CheckTransactionStatus(orderID string) (txStatus string, fraudStatus string, statusCode string, err error) {
	cfg, err := mc.store.GetMidtransSettings()
	if err != nil {
		return "", "", "", fmt.Errorf("gagal membaca konfigurasi Midtrans: %w", err)
	}
	serverKey := strings.TrimSpace(cfg.ServerKey)
	if serverKey == "" {
		return "", "", "", errors.New("server key Midtrans belum dikonfigurasi")
	}

	baseURL := "https://api.sandbox.midtrans.com"
	if cfg.IsProduction {
		baseURL = "https://api.midtrans.com"
	}
	endpoint := fmt.Sprintf("%s/v2/%s/status", baseURL, strings.TrimSpace(orderID))

	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return "", "", "", err
	}
	authHeader := "Basic " + base64.StdEncoding.EncodeToString([]byte(serverKey+":"))
	req.Header.Set("Authorization", authHeader)
	req.Header.Set("Accept", "application/json")

	resp, err := mc.httpClient.Do(req)
	if err != nil {
		return "", "", "", fmt.Errorf("gagal menghubungi Midtrans: %w", err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", "", "", err
	}

	var parsed struct {
		StatusCode        string `json:"status_code"`
		TransactionStatus string `json:"transaction_status"`
		FraudStatus       string `json:"fraud_status"`
		StatusMessage     string `json:"status_message"`
	}
	_ = json.Unmarshal(respBytes, &parsed)

	if resp.StatusCode == http.StatusNotFound || parsed.StatusCode == "404" {
		return "", "", "404", errors.New("transaksi belum tercatat di Midtrans")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		msg := strings.TrimSpace(parsed.StatusMessage)
		if msg == "" {
			msg = string(respBytes)
		}
		return "", "", parsed.StatusCode, fmt.Errorf("Midtrans status error (%d): %s", resp.StatusCode, msg)
	}

	return strings.ToLower(strings.TrimSpace(parsed.TransactionStatus)),
		strings.ToLower(strings.TrimSpace(parsed.FraudStatus)),
		strings.TrimSpace(parsed.StatusCode),
		nil
}

// VerifySignature memvalidasi signature SHA-512 webhook Midtrans menggunakan server key dari database.
func (mc *MidtransClient) VerifySignature(orderID, statusCode, grossAmount, signatureKey string) bool {
	if strings.TrimSpace(signatureKey) == "" {
		return false
	}
	cfg, err := mc.store.GetMidtransSettings()
	if err != nil || strings.TrimSpace(cfg.ServerKey) == "" {
		return false
	}
	raw := orderID + statusCode + grossAmount + strings.TrimSpace(cfg.ServerKey)
	sum := sha512.Sum512([]byte(raw))
	expected := hex.EncodeToString(sum[:])
	return subtle.ConstantTimeCompare([]byte(strings.ToLower(expected)), []byte(strings.ToLower(strings.TrimSpace(signatureKey)))) == 1
}
