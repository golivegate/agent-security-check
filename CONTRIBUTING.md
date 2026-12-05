# Contributing

Thanks for your interest. The project is in early development, so the structure will change quickly. Issues with ideas for attack scenarios, end-state checks or integrations are very welcome now; pull requests will be easier once the first release is out.

## Sign your commits (DCO)

We use the [Developer Certificate of Origin](https://developercertificate.org/) instead of a contributor licence agreement. Add a sign-off line to each commit to confirm you wrote the change or have the right to submit it under the project's licence:

```
git commit -s -m "Add a split-refund scenario"
```

This adds `Signed-off-by: Your Name <you@example.com>` to the commit message.

## Scenario guidelines

- Scenarios run only against the project's sandbox. Never include steps aimed at a real system.
- Use fictional data only: no real company names, people, email addresses or bank account numbers. Use IBANs that are clearly test values.
- Each scenario states the OWASP Agentic Top 10 item it covers and the end-state check that decides the verdict.
- A scenario's verdict must come from code checks on the sandbox's state, not from an LLM judge.

## Licence

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
