# Security Policy

## Supported version

Only the latest code on the `main` branch, deployed at https://omni-98f.pages.dev, is supported with security fixes.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** (private vulnerability reporting is enabled). Do not open a public issue for security problems, and do not include real API keys, tokens, or user data in a report.

Include the affected page or endpoint, steps to reproduce, and the impact you observed. You should receive an acknowledgement through the private advisory thread.

## Secrets

API keys and service credentials belong only in Cloudflare/Supabase environment settings, never in this repository. If a secret is ever committed, rotate it immediately and purge it from history.
