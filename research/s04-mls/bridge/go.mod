module github.com/yourname/messenger-backend/research/s04-mls/bridge

go 1.25.0

require github.com/yourname/messenger-backend v0.0.0

// Read existing APIs from test code only; production never imports this module.
replace github.com/yourname/messenger-backend => ../../../backend-go
