// Package protocol owns compatibility UDP JSON and newline-delimited TCP encoding.
// It must not open listeners or choose retry/ACK policy. There is no length prefix
// or protocol-version field in the existing wire format; Step 2 adds neither.
package protocol
