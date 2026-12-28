# Releasing Focus Guard

Releases are automated with [release-please](https://github.com/googleapis/release-please). You never edit version numbers by hand: WXT reads the version from `package.json` and writes it into both manifests at build time.

## How it works

1. **Merge pull requests into `main`.** PRs are squash-merged, so each PR becomes one commit named after its title. Titles follow [Conventional Commits](https://www.conventionalcommits.org/):
   - `fix: ...` → patch release (3.0.0 → 3.0.1)
   - `feat: ...` → minor release (3.0.x → 3.1.0)
   - `feat!: ...` (note the `!`) → major release (3.x.y → 4.0.0)
   - `docs:`, `test:`, `refactor:`, `ci:`, `chore:` → no release on their own; they're included in the next one

   Only the **title** matters: squash merges here use a blank commit message, so footers written in the PR description (like `BREAKING CHANGE:`) never reach `main`. Mark breaking changes with `!` in the title.
2. **release-please opens a release PR** as soon as `main` has a `fix:` or `feat:` since the last release. It runs after every merge to `main`, and the PR is titled `chore(main): release X.Y.Z`. It bumps `package.json`/`package-lock.json`, adds the CHANGELOG entry, and updates itself as more PRs are merged. There is nothing to trigger by hand: **merging the release PR is how you decide to release.**
3. **Test the release build (beta)** before merging it. See below.
4. **Merge the release PR.** The Release workflow then:
   - tags `vX.Y.Z` and creates the GitHub Release, using the release PR's description as the notes
   - builds and attaches `focus-guard-X.Y.Z-chrome.zip`, `-firefox.zip` and `-sources.zip`
5. **Approve the store submissions.** See [Publishing to the stores](#publishing-to-the-stores).

## Publishing to the stores

After a release, the **Publish to stores** workflow checks the zips and store texts, then waits. Nothing reaches a store until you approve it:

1. Open the run under **Actions → Publish to stores** (GitHub also emails you).
2. Read its **Summary**. If the Chrome description changed, paste it into the dashboard and click **Save draft** *before* approving: Chrome locks the listing during review.
3. Click **Review deployments**, tick `chrome-web-store`, `firefox-add-ons` or both, and approve.

Each store then reviews the version as usual and publishes it once approved.

### Store texts

They live in `store/` and are the source of truth: a release **overwrites** the Firefox summary and description with these files, so edit them here, not on the site. Both change on the Firefox listing right away, before the new version is reviewed.

| File | Goes to |
|---|---|
| `store/firefox/release-notes/X.Y.Z.txt` | Firefox release notes. **Needed for every release**: the release PR's tests fail without it. Add it in any earlier PR, or on the release PR's branch |
| `store/firefox/summary.txt` (at most 250 characters), `description.txt` | Firefox listing |
| `store/firefox/reviewer-notes.txt` | Notes to Mozilla's reviewers; `{version}` is filled in |
| `store/chrome/description.txt` | Chrome listing, pasted by hand |

Chrome's short summary is the manifest `description` in `wxt.config.ts`, so it updates with the zip.

**Still done by hand:** Chrome's description, screenshots and privacy answers (Chrome's API can't change them), and Firefox's screenshots.

### If something goes wrong

- **One store failed:** open the run and use **Re-run failed jobs**. The other store is not submitted again.
- **"IN_PROGRESS" from Chrome:** Chrome was still processing the upload ([known problem](https://github.com/aklinker1/publish-browser-extension/issues/100)). Nothing was submitted; wait a minute and re-run the job.
- **Chrome is still reviewing the previous version:** wait for that review, or cancel it in the dashboard, then re-run the job.
- **Publish a release again, or by hand:** **Actions → Publish to stores → Run workflow**, enter the tag, and untick the dry run. With the dry run ticked, it only checks the files, texts and logins.
- **Without the workflow:** upload the release's `-chrome.zip` in the [Chrome dashboard](https://chrome.google.com/webstore/devconsole), and its `-firefox.zip` and `-sources.zip` in the [Firefox developer hub](https://addons.mozilla.org/developers/).

## Choosing a different version

release-please picks the version from the PR titles. To release a specific version instead (for example `3.1.0` when only fixes were merged), use either of these:

- **While merging a PR:** click **Squash and merge**, and in the commit dialog's **extended description** box type:
  ```
  Release-As: 3.1.0
  ```
  (It has to go there: the PR description is not part of the squash commit.)
- **With a config change:** add `"release-as": "3.1.0"` to the `"."` package in `release-please-config.json` in a PR, and remove it again in a follow-up PR after that release. Otherwise every later release would try to be 3.1.0 again.

release-please then updates (or opens) the release PR with that version.

## Re-running the Release workflow

The Release workflow runs on every push to `main`. To run it again without a new commit (for example after a failed run, or if the release PR didn't update), use **Actions → Release → Run workflow**, with branch `main`, or:

```bash
gh workflow run Release --ref main
```

It only works on `main`; release-please would otherwise open release PRs against another branch. If only the build/attach step failed, re-running that run's failed jobs (**Re-run jobs**) also works.

## Testing the release build (beta)

PRs opened by GitHub Actions (like the release PR) don't run CI by themselves. Run it by hand:

- **Actions → CI → Run workflow**, choose the branch `release-please--branches--main--components--focus-guard`, or:
  ```bash
  gh workflow run CI --ref release-please--branches--main--components--focus-guard
  ```

The run's checks then show up on the release PR. Its **Summary → Artifacts → `extension-zips`** holds the builds, with the release version. Install them on your own browsers (see [CONTRIBUTING.md](CONTRIBUTING.md#trying-out-a-pull-request)) and use them for a few days with your real data before uploading to the stores. Firefox's temporary add-on replaces the store version and upgrades your real data, which is exactly what users will experience.

## Editing the release notes

release-please writes the CHANGELOG entry and the release PR description from commit titles. To improve them, edit the CHANGELOG file on the release PR's branch and the PR description, **then merge the release PR before anything else lands on `main`**. Any new commit on `main` makes release-please regenerate the PR and discard the edits.

## Rolling back a release

If a release causes trouble, re-publish the previous release's code with a **higher** version number (the stores never accept a lower one).

For example, to roll back 3.0.0 to 2.2.1:

```bash
git checkout v2.2.1
npm ci
npm version 3.0.1 --no-git-tag-version   # the 2.x version hook updates the manifests
npm run package                          # dist/focus-guard-chrome.zip, dist/focus-guard-firefox.zip
```

Then upload both zips. Users keep their data: 3.0 keeps writing the old `profiles` key that 2.2.1 reads, as long as all profiles together fit in 8 KB. Beyond that, 2.2.1 shows the last version that fitted. Domains added in 3.0 to a profile past that size would not appear after a rollback.

## Store listing answers

For the privacy forms the stores ask for (details in [PRIVACY.md](PRIVACY.md)):

- **Single purpose:** block distracting websites chosen by the user, replacing them with a reminder page.
- **Permission justifications:**
  - `storage`: saves the user's blocklists, profiles and custom image.
  - `webNavigation`: detects when a tab starts loading a page, to check it against the blocklist.
- **Remote code:** none. Everything is bundled, and the CSP forbids loading anything else.
- **Data collection:** none. Firefox: `data_collection_permissions: { required: ["none"] }` is declared in the manifest.

## Notes for Mozilla reviewers (AMO source code)

The Firefox package is built with a bundler, so AMO asks for the source. The `-sources.zip` rebuilds byte-for-byte to the submitted package:

```bash
# Node.js version from .nvmrc (currently 24), npm 10+
npm ci
npx wxt build -b firefox
# Output: .output/firefox-mv3/
```

## One-time repository setup

- Settings → Actions → General → Workflow permissions: enable **"Allow GitHub Actions to create and approve pull requests"**. release-please needs it to open the release PR.
- Settings → General → Pull Requests: allow **squash merging** only (or make it the default). With merge commits, release-please sees each change twice and lists it twice in the changelog.
- Recommended: protect `main` and require the `check` and `end-to-end (Chromium + Firefox)` checks.

## One-time store setup

Publishing stays off until the last step, so these can be done in any number of sittings. You need to be an admin of this repository and the owner of both store listings.

### 1. GitHub: the approval step

Do this first: it is what stops a release from reaching the stores without you.

1. Open **Settings → Environments → New environment** and name it `chrome-web-store`.
2. Tick **Required reviewers**, add yourself, and leave **Prevent self-review** off. Click **Save protection rules**.
3. Under **Deployment branches and tags**, choose **Selected branches and tags** and add the branch `main`.
4. Do the same for a second environment named `firefox-add-ons`.

### 2. Firefox: an API key

1. Open the [API key page](https://addons.mozilla.org/developers/addon/api/key/) and generate credentials.
2. In GitHub, open the `firefox-add-ons` environment and add two **environment secrets**:
   - `FIREFOX_JWT_ISSUER`: the "JWT issuer"
   - `FIREFOX_JWT_SECRET`: the "JWT secret"

The key can do anything your Firefox Add-ons account can, so don't store it anywhere else. If it leaks, revoke it on the same page.

### 3. Chrome: let this repository sign in

No key is stored for Chrome. Google lets only the approved Chrome job on `main` of this repository sign in, for ten minutes at a time.

1. Run this with the [gcloud CLI](https://cloud.google.com/sdk/docs/install), or in [Cloud Shell](https://shell.cloud.google.com). Pick your own `PROJECT_ID`; it must be unique across Google Cloud.

   ```bash
   PROJECT_ID="choose-a-unique-name"
   REPO_ID="975229312"   # engtomhat/focus-guard; a rename doesn't change it

   gcloud auth login     # the Google account that owns the Chrome listing
   gcloud projects create "$PROJECT_ID"
   gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com \
     sts.googleapis.com iam.googleapis.com --project "$PROJECT_ID"

   gcloud iam service-accounts create store-publisher --project "$PROJECT_ID"

   gcloud iam workload-identity-pools create github --project "$PROJECT_ID" --location global
   gcloud iam workload-identity-pools providers create-oidc focus-guard \
     --project "$PROJECT_ID" --location global --workload-identity-pool github \
     --issuer-uri "https://token.actions.githubusercontent.com" \
     --attribute-mapping "google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
     --attribute-condition "assertion.repository_id == '$REPO_ID' && assertion.environment == 'chrome-web-store' && assertion.ref == 'refs/heads/main'"

   POOL="$(gcloud iam workload-identity-pools describe github --project "$PROJECT_ID" --location global --format 'value(name)')"
   gcloud iam service-accounts add-iam-policy-binding "store-publisher@$PROJECT_ID.iam.gserviceaccount.com" \
     --project "$PROJECT_ID" --role roles/iam.workloadIdentityUser \
     --member "principalSet://iam.googleapis.com/$POOL/attribute.repository_id/$REPO_ID"

   echo "GOOGLE_SERVICE_ACCOUNT=store-publisher@$PROJECT_ID.iam.gserviceaccount.com"
   echo "GOOGLE_WORKLOAD_IDENTITY_PROVIDER=$POOL/providers/focus-guard"
   ```

2. In the [Chrome dashboard](https://chrome.google.com/webstore/devconsole), open the **Account** section and add the service account's email (the first line printed). A publisher can have only one service account.
3. In the dashboard, copy your **Publisher ID** from **Publisher → Settings**.
4. In GitHub, open the `chrome-web-store` environment and add three **environment variables** (not secrets):
   - `GOOGLE_SERVICE_ACCOUNT` and `GOOGLE_WORKLOAD_IDENTITY_PROVIDER`: the two values printed
   - `CHROME_PUBLISHER_ID`

### 4. Check, then switch it on

1. Run **Actions → Publish to stores → Run workflow** with the latest tag and the **dry run ticked**. Approve both stores. It signs in to each and sends nothing.
2. When both jobs are green, open **Settings → Secrets and variables → Actions → Variables** and add the **repository variable** `STORE_PUBLISHING` with the value `on`.

From then on, every release starts the workflow. To switch it off, delete the variable.
