# Releasing

For maintainers. Order matters: the npm and PyPI pages link to the repository, and the Action is used by tag.

## Before

- The repository is public and visible signed out; GitHub Actions are enabled and `main` is green.
- `CHANGELOG.md` has the new version; `package.json` and `python/pyproject.toml` carry the same version.
- An npm account with 2FA, and a PyPI account with an API token (`__token__`), each owning the package name.

## Check locally

```sh
npm ci && npm test                                   # builds, then runs the tests
npm pack --dry-run                                   # what goes into the npm package
python -m pip install --upgrade build twine
python -m build python/ && twine check python/dist/*
python -m pip install python/dist/*.whl            # the adapter tests import the installed package
python -m unittest discover -s python/tests && python -m unittest discover -s examples/own-agent
```

## Publish

```sh
npm publish --access public                          # runs the tests again first (prepublishOnly)
twine upload python/dist/*
git tag -a v0.1.0 -m "agent-security-check 0.1.0" && git push origin v0.1.0
git tag -f v0 v0.1.0 && git push -f origin v0        # moving major tag for the GitHub Action
```

Then create a GitHub release from the `v0.1.0` tag with the changelog section as its notes. To list the Action in
the GitHub Marketplace, tick "Publish this Action to the GitHub Marketplace" on that release.

## After

- `npx agent-security-check@latest list` and `pip install agent-security-check` work from a clean machine.
- Merge the `launch-docs` branch: it switches `@main` to `@v0` in the docs and drops the "until the first npm
  release" notes.
