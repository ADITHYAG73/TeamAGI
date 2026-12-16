package httpapi

import (
	"encoding/json"
	"net/http"
)

// Error codes (docs §3.4 error envelope).
const (
	CodeInvalidRequest  = "invalid_request"    // 400
	CodeForbiddenOrigin = "forbidden_origin"   // 403
	CodeNotFound        = "not_found"          // 404 (unknown /api route)
	CodeStepNotFound    = "exercise_not_found" // 404
	CodeMethod          = "method_not_allowed" // 405
	CodeTooLarge        = "payload_too_large"  // 413
	CodeUnsupportedType = "unsupported_media_type"
	CodeRateLimited     = "rate_limited"   // 429
	CodeUnauthorized    = "unauthorized"   // 401
	CodeProviderError   = "provider_error" // 502
	CodeTimeout         = "timeout"        // 504
	CodeInternal        = "internal"       // 500

	// Social / multiplayer codes (docs/MULTIPLAYER.md).
	CodeHandleTaken    = "handle_taken"    // 409
	CodeInvalidHandle  = "invalid_handle"  // 400
	CodeInvalidEvent   = "invalid_event"   // 400
	CodeSquadNotFound  = "squad_not_found" // 404
	CodeSquadFull      = "squad_full"      // 409
	CodeSocialDisabled = "social_disabled" // 503
)

type errorBody struct {
	Error errorDetail `json:"error"`
}

type errorDetail struct {
	Code      string `json:"code"`
	Message   string `json:"message"`
	RequestID string `json:"request_id"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

// writeError writes the error envelope and records the code for the access log.
func writeError(w http.ResponseWriter, r *http.Request, status int, code, msg string) {
	if info := infoFrom(r.Context()); info != nil {
		info.ErrorCode = code
	}
	writeJSON(w, status, errorBody{Error: errorDetail{Code: code, Message: msg, RequestID: RequestIDFrom(r.Context())}})
}
