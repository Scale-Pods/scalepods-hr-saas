# ScalePods WhatsApp Business Integration — Knowledge Base

## 1. Where to Go (Navigation & Workspace)

- **Dedicated WhatsApp Dashboard (`/whatsapp`)**: Accessible from the **WhatsApp** item in the left sidebar or by clicking **Open Dashboard** in **Settings → Channel Identities & Integrations**.
  - **Overview & Replies Tab**: Filter messages by date (`Today`, `Last 7 Days`, `Last 30 Days`, or custom `From` / `To` dates) and by direction (`All`, `Candidate Replies Only`, `Outbound Only`, `Failed Only`). View KPI counts (`Sent`, `Delivered`, `Read`, `Candidate Replies`, `Failed`) and click **Reply Here** on any message to open the inline chat panel.
  - **Templates Tab**: Search and filter templates (`APPROVED`, `PENDING`, `REJECTED`, `MISSING`). Click **+ New Template** to build a template with Headers (`TEXT`, `IMAGE`, `VIDEO`, `DOCUMENT`), Body variables, Footers, Buttons (`QUICK_REPLY`, `URL`, `PHONE_NUMBER`, `FLOW`), or `AUTHENTICATION` OTP, with a **Live WhatsApp Preview**. Click **Edit** on any template with a Meta ID to update and re-submit it to Meta, or **Delete** on custom templates.
  - **Number Health & Profile Tab**: View Meta Quality Rating (`GREEN`/`YELLOW`/`RED`), Messaging Tier, Display Name status, Meta Account Alerts, and edit your WhatsApp Business Profile (`about`, `description`, `email`, `websites`, `vertical`).
  - **WhatsApp Flows Tab**: List WABA Flows and 1-click publish prebuilt **Candidate Screening** or **Interview Slot Picker** Flows.
- **Settings (`/settings`)**: Connect or disconnect your WhatsApp Business Account via **Meta Embedded Signup (v4)**, verify WABA Payment & Billing, and toggle/configure the **WhatsApp AI Reply Agent** (plus upload knowledge base documents for auto-replies).
- **In-App Setup & Usage Guide (`/guide/whatsapp-setup`)**: Step-by-step visual onboarding guide.

---

## 2. Backend API Endpoints

| Endpoint | Methods | Purpose |
| :--- | :--- | :--- |
| `/api/integrations/whatsapp/config` | `GET` | Returns `app_id`, `config_id`, `graph_version`, `is_configured` |
| `/api/integrations/whatsapp/embedded-signup` | `POST` | Exchanges OAuth code, subscribes webhooks, registers phone (or triggers Coexistence sync), provisions default templates |
| `/api/integrations/whatsapp/coexistence/sync` | `GET`, `POST` | Reads Coexistence sync status and triggers `smb_app_state_sync` (contacts) or `history` (chats) sync |
| `/api/integrations/whatsapp` | `DELETE` | Disconnects tenant WABA (reverts to platform fallback) |
| `/api/integrations/whatsapp/templates` | `GET`, `POST`, `PATCH`, `DELETE` | Syncs, creates, edits, and deletes Meta message templates |
| `/api/integrations/whatsapp/templates/upload` | `POST` | Uploads sample `IMAGE`/`VIDEO`/`DOCUMENT` via Meta Resumable Upload API (`header_handle`) |
| `/api/integrations/whatsapp/profile` | `GET`, `PATCH` | Fetches phone health/quality and updates WhatsApp Business Profile |
| `/api/integrations/whatsapp/analytics` | `GET` | Date-filtered (`startDate`, `endDate`, `days`, `direction`) KPIs, `recent_messages`, and Meta WABA `analytics` |
| `/api/integrations/whatsapp/flows` | `GET`, `POST` | Lists and creates/publishes WhatsApp Flows |
| `/api/integrations/whatsapp/payment` | `GET`, `POST` | Checks WABA billing/payment status and Meta Billing Hub deep link |
| `/api/candidates/[id]/whatsapp/send` | `GET`, `POST` | Loads thread + approved templates, marks inbound as read, sends `text`, `media` (`multipart/form-data`), `interactive`, `template`, or `reaction` |
| `/api/candidates/[id]/whatsapp/call` | `POST` | Requests call permission and initiates/controls WebRTC calls |
| `/api/webhooks/whatsapp` | `GET`, `POST` | Verifies webhook and processes statuses, inbound messages, template updates, quality/name/account updates, call events, and Coexistence (`smb_message_echoes`, `smb_app_state_sync`, `history`) |
| `/api/webhooks/whatsapp/flow-endpoint` | `POST` | RSA-OAEP + AES-128-GCM encrypted Flow Data Exchange endpoint (`WHATSAPP_FLOW_PRIVATE_KEY`) |
