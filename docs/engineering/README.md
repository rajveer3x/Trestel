# Trestel engineering references

Start with the [numbered implementation queue](../../context/progress-tracker.md). Give the coding agent one linked feature spec at a time. The six files in [AGENTS.md](../../AGENTS.md) establish shared expectations. The original [Word overview](../Trestel-Project-Specification.docx) records the initial concept. The current feature specs and contracts define the complete application and its ₹0 deployment.

| Area | Where to look |
| --- | --- |
| Data | [Relationships, access and transactions](database.md) and [PostgreSQL baseline](schema.sql) |
| HTTP | [Operation guide](api.md) and [OpenAPI 3.1](openapi.json) |
| Collaboration and execution | [Service boundaries, sequences, WebSocket and runner protocols](system.md) |
| Product design | [Screen layouts, wireframes and design system](ui.md) |
| AI | [Prompts, usage policy and evaluation set](ai.md) and [JSON Schema](copilot.schema.json) |
| Security | [Threat model and test matrix](security.md) |
| Operations | [Install, deploy, restore and measure](deployment.md) |
| Delivery | [All numbered features](../../context/progress-tracker.md) and [learning handoff](../../context/ai-workflow-rules.md) |

Use the SQL for physical keys, OpenAPI for HTTP shapes, the system protocol for socket and runner traffic and the AI schema for provider output. The authoring and copilot features use owner-only version and draft listings. Record other necessary contract extensions and update consumers, role tests and reference files in the same change. Each feature’s acceptance checks and the final clean-install walkthrough establish what actually works.
