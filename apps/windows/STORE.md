# Publishing CapeTown for Windows in the Microsoft Store

Checked against Microsoft's pages in December 2026 (Store Policies 7.20). Their rules change; read the
linked pages again before a submission.

## Once

1. **Developer account, as a company.** Start at https://storedeveloper.microsoft.com and choose the company
   account, so the Store shows the company as the publisher and not a person. Microsoft's page says the new
   sign-up has no registration fee; the company is verified with its documents. An individual account
   cannot be turned into a company account later.
   (https://learn.microsoft.com/windows/apps/publish/partner-center/open-a-developer-account)
2. **Reserve the name** "CapeTown" in Partner Center (Apps and games, New product, MSIX or PWA app).
   If the name is taken, pick the closest free one; the name in the Store may differ from the window title.
3. **Copy three values** from the product's "Product identity" page: Package/Identity/Name,
   Package/Identity/Publisher (starts with `CN=`) and Package/Properties/PublisherDisplayName.

## For every version

1. Raise `<Version>` in `CapeTown.csproj` (the Store refuses a version it already has).
2. On GitHub: Actions, "Windows app", Run workflow, and enter the three values. The run builds and tests
   the app on Windows; its result "capetown-windows-store" holds the `.msix` file for the Store. The Store
   signs it, so no certificate is needed.
3. In Partner Center create a submission, upload the file and fill in the listing.

## What the submission asks for

- **Why the app needs "runFullTrust".** Answer: "CapeTown is a desktop program (.NET, WebView2) with an icon
  in the notification area; it needs no administrator rights and installs no drivers or services."
- **Privacy policy address** (policy 10.5.1; always required for a desktop program). The site needs a
  privacy policy page first.
- **Data the app collects**: wherever the submission asks, declare screen time as usage data linked to the
  person. The server can record it per account and day, keeps it for 90 days, and the administrators see it by
  name. The privacy policy names it too.
- **Rules for users** (policy 11.12, because people post their own content): terms or content rules that
  can be read in the app and on the site, and a way to report content inside the app. Report exists in the
  app; the rules page is still to be written.
- **Age rating**: the questionnaire in Partner Center. Answer it for a messenger where people talk to each
  other and share content, with small games.
- **A test account** (policy 10.3.1): the reviewers must be able to sign in. Give them an account made for
  this, with sign-in details in "Notes for certification".
- **Category**: Social. The games inside do not make it a game.
- **Listing**: description, at least one screenshot of the Windows app (1366 x 768 or larger), the logo.
- **Web site of the app** must belong to the publisher (policy 10.1.1): capetown-app.site.

Review takes up to three working days according to Microsoft.

## After it is in the Store

Updates of the messenger itself need no new submission: the app shows the live site. A new submission is
needed only when this Windows program changes.
