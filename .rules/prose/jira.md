# Jira writes, links and estimates (this repository)

`scripts/jira_agent.py` writes as a dedicated account so the tracker shows what an agent did rather than
what the human did; that is why the rules insist on it for every write and leave reads to the integration.
It prints one line naming the rejected fields and exits non-zero when Jira refuses something, and it never
prints the token or Jira's response body - a failure that echoes a credential would end up in a log or a
ticket, which is the outcome the credential rule exists to prevent.
