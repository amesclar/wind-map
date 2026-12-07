<!-- GENERATED FILE. Do not edit by hand. -->
<!-- Source of truth: .rules/local/jira.md and .rules/prose/jira.md.
     Change a rule there, then run: python scripts/rules.py render -->

# Jira writes, links and estimates (this repository)

The tracker is Jira, project `SCRUM`. The core rules say when a ticket and a link are required; this file
holds this repository's mechanics.

- **Every write goes through the agent's own account:** issue, comment, transition, link, attachment,
  estimate and resolution all use `python scripts/jira_agent.py` (`create`, `comment`, `transition`,
  `set`, `link`, `attach`, `myself`), so the history shows what the agent did. Do not write through the
  Jira integration, which acts as the human account; reads may use it.
- **Screenshots and logs (SCRUM-535):** attach them with `attach <KEY> --file <path> [--name <name>]`. It
  uploads as the agent account, so evidence goes through the same path as the report.
- **Credentials (SCRUM-313):** the token is read from `FREEBUFF_JIRA_KEY`, or from the variable named with
  `--key-variable` - use `KIRO_JIRA_KEY` when Kiro is the tool writing, so each bot authors its own
  writes. Never write a token, or part of one, into the repository, a command line, a log or a ticket.
  `python scripts/jira_agent.py myself` prints the account a key belongs to; check it before claiming
  who authored something.
- **The environment matters:** a non-interactive agent shell does not read the profile, so run it as
  `zsh -ic 'python scripts/jira_agent.py …'`, through the project venv when the shell's `python` is older
  than 3.14.
- **Story points** live in `customfield_10016`, the "Story point estimate" field, not "Story Points": set
  it on create or with `set --fields '{"customfield_10016": <n>}'`. `Story`, `Task` and `Epic` are
  accepted; `Feature` fails with `Jira returned 400: issuetype`.
- **Unclear writes:** ask before recalling a token or rewriting a description; a comment is the cheap way
  to correct the record.

## How it works

`scripts/jira_agent.py` writes as a dedicated account so the tracker shows what an agent did rather than
what the human did; that is why the rules insist on it for every write and leave reads to the integration.
It prints one line naming the rejected fields and exits non-zero when Jira refuses something, and it never
prints the token or Jira's response body - a failure that echoes a credential would end up in a log or a
ticket, which is the outcome the credential rule exists to prevent.
