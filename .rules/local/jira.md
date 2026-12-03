# Jira writes, links and estimates (this repository)

The tracker is Jira, project `SCRUM`. The core rules say when a ticket and a link are required; this file
holds this repository's mechanics.

- **Every write goes through the agent's own account:** issue, comment, transition, link, attachment,
  estimate and resolution all use `python scripts/jira_agent.py` (`create`, `comment`, `transition`,
  `set`, `link`, `attach`, `myself`), so the history shows what the agent did. Do not write through
  the Jira integration, which acts as the human account.
- **Screenshots and logs (SCRUM-535):** attach them with
  `attach <KEY> --file <path> [--name <name>]`. It uploads one file to the issue as the agent
  account and prints the attachment ids, so evidence goes through the same path as the report.
- **Reads** (search, get issue, permissions) may use the integration tools.
- **Credentials (SCRUM-313):** the token is read from `FREEBUFF_JIRA_KEY`, or from the variable named with
  `--key-variable` — use `KIRO_JIRA_KEY` when Kiro is the tool writing, so each bot authors its own
  writes. Never write a token, or part of one, into the repository, a command line, a log or a ticket.
- **Check the identity:** `python scripts/jira_agent.py myself` (with `--key-variable KIRO_JIRA_KEY` for
  the second) prints the account a key belongs to; do that before claiming who authored something.
- **The environment matters:** a non-interactive agent shell does not read the profile, so run it as
  `zsh -ic 'python scripts/jira_agent.py …'`, through the project venv when the shell's `python` is older
  than 3.14.
- **Errors:** the script prints one line naming the rejected fields and exits non-zero; it never prints
  the token or Jira's response body. Its docstring documents the rest.
- **Story points** live in Jira's "Story point estimate" field, `customfield_10016` — not "Story Points".
  Set it on create or with `set --fields '{"customfield_10016": <n>}'`.
- **Issue types:** `Story`, `Task` and `Epic` are accepted; `Feature` fails with
  `Jira returned 400: issuetype`.
- **Dependency links:** `Blocks` (the blocker is the `inwardIssue`, the blocked ticket the `outwardIssue`,
  so the blocked ticket shows "is blocked by") and `Relates` for loose or parallel connections; hierarchy
  is the parent field. Create the tickets, then the links, then verify with `getJiraIssue` or
  `issue in linkedIssues(SCRUM-117)`.
- **Unclear writes:** ask before recalling a token or rewriting a description; a comment is the cheap way
  to correct the record.
