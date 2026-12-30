# Sheets CRM for Claude

## What it does

This small server lets Claude read the leads in your Google Sheet, so you can ask questions like "Which leads are Qualified?" It can only read. It cannot change your sheet.

## The three tools

Claude picks the right tool for your question.

| Tool | What it returns |
| --- | --- |
| `list_leads` | Every lead in the sheet |
| `find_lead` | One lead, found by their full email address |
| `leads_by_status` | All leads that are New, Contacted, Qualified, Won or Lost |

## Setup

You need [Claude Code](https://code.claude.com/docs) and either [Node.js 22](https://nodejs.org) or newer (to run locally) or [Docker](https://docs.docker.com/get-docker/). Commands are for a Mac or Linux terminal; on Windows, use WSL. Run them from this project's folder. Replace everything in `<ANGLE_BRACKETS>`, including the brackets.

### 1. Prepare the sheet

Name the tab `Leads`. Put headings in row 1 and leads from row 2, with columns A to E in this order: name, email, company, status, last contact (such as 2026-01-31).

### 2. Create a Google service account

A service account is a Google login for a program instead of a person.

1. Open the [Google Cloud console](https://console.cloud.google.com) and create or choose a project.
2. Search for **Google Sheets API** and click **Enable**.
3. Go to **IAM & Admin > Service Accounts** and create one. It needs no project roles.
4. Open it, then choose **Keys > Add key > Create new key > JSON**. A key file downloads.
5. Move the file to a private folder outside this project. Then run `chmod 600 "<FULL_PATH_TO_KEY_FILE>"` so only you can read it.

If Google blocks key creation, ask your Google Cloud administrator for help.

### 3. Share the sheet as Viewer

Copy the service account's email address (it ends in `.iam.gserviceaccount.com`). In your sheet, click **Share**, paste the address, choose **Viewer** and confirm.

### 4. Set the environment variables

Create a text file outside this project, for example `<FULL_PATH_TO_SETTINGS_FILE>`, containing:

```sh
export SHEET_ID="<YOUR_SHEET_ID>"
export GOOGLE_SA_KEY_PATH="<FULL_PATH_TO_KEY_FILE>"
export MCP_TOKEN="<YOUR_LONG_RANDOM_TOKEN>"
```

- `SHEET_ID` is the part of the sheet's web address between `/d/` and `/edit`.
- `MCP_TOKEN` is a password you make up, needed only for Docker. Run `openssl rand -hex 32` to create one.

Run `chmod 600 "<FULL_PATH_TO_SETTINGS_FILE>"`. Then load the settings, and do this again in every new terminal window:

```sh
source "<FULL_PATH_TO_SETTINGS_FILE>"
```

## Run locally

This is the simplest option. Build the server once:

```sh
npm ci && npm run build
```

You don't need to start it yourself: Claude Code does that.

## Run in Docker

Use this if you prefer not to install Node.js.

```sh
docker build -t sheets-crm-mcp .
docker run -d --name sheets-crm -p 127.0.0.1:3000:3000 \
  -e SHEET_ID -e MCP_TOKEN -e GOOGLE_SA_KEY_PATH=/secrets/sa.json \
  -v "$GOOGLE_SA_KEY_PATH:/secrets/sa.json:ro" sheets-crm-mcp
```

Keep `127.0.0.1` in the command: it means only your own computer can connect. Use `docker stop sheets-crm` and `docker start sheets-crm` to stop and start it. To change a setting, run `docker rm -f sheets-crm`, load the settings again, and repeat `docker run`.

## Connect from Claude Code

**Local:** in the terminal where you loaded the settings, run `claude` from this folder. Approve the `sheets-crm` server when asked. The included `.mcp.json` file does the rest.

**Docker:** run this once, with the settings loaded, then run `claude` from this folder. If you're asked about the local `sheets-crm` server, decline it.

```sh
claude mcp add --transport http sheets-crm-http http://localhost:3000/mcp \
  --header "Authorization: Bearer $MCP_TOKEN"
```

To check it, type `/mcp` in Claude Code, then ask "Which leads are Qualified?"

## Troubleshooting

- **A variable "is not set":** load the settings file, then restart Claude Code or recreate the container.
- **"Could not load the service account key":** check the key file's path. On Linux with Docker, also add `--user "$(id -u):$(id -g)"` after `docker run -d`.
- **403, no access:** share the sheet with the service account and check that the Google Sheets API is enabled.
- **404, sheet not found:** check `SHEET_ID`.
- **400, could not read the range:** the tab must be named `Leads`, in a real Google Sheet, not an uploaded Excel file.
- **Docker won't connect:** run `docker ps` to see if it is running, and `docker logs sheets-crm` for errors.
- **401 Unauthorized:** the tokens don't match. Run `claude mcp remove sheets-crm-http`, then add it again.

## Security

- **Read-only.** The server asks Google only for read access to Sheets (the `spreadsheets.readonly` scope), and the service account is only a Viewer. It can read any sheet shared with it, so share only this one.
- **Token required.** The Docker version rejects any request without your `MCP_TOKEN`. Treat it like a password. Claude Code saves a copy in its own settings on your computer.
- **Protect the key file.** Docker mounts it read-only, and it is not copied into the image. Never put the key or your settings file in git. If the key leaks, delete it in Google Cloud and create a new one.
- **HTTPS before any network use.** The server uses plain HTTP, which is only safe on your own computer. Before other machines can reach it, put it behind HTTPS, or your token and leads could be read in transit.
- **Your data goes to Claude.** The rows Claude reads, including names and email addresses, are sent to Anthropic, the company that runs Claude. `list_leads` sends every row. Check that this fits your privacy obligations.
