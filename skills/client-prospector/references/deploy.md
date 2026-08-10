# Getting the site online

Two separate jobs: putting a demo somewhere the owner can open on their phone,
and putting the paid site on their own domain.

## 1. Preview it locally

```bash
npx serve ./out/sites/joes-plumbing
```

Or just open `index.html` in a browser - it is a single file with no
dependencies, so `file://` works fine.

## 2. Host the demo (free, no account needed to start)

**Netlify Drop** - drag the site folder onto <https://app.netlify.com/drop>.
You get a URL in about ten seconds. Rename the site to something readable
(`joes-plumbing-demo.netlify.app`) in Site settings, because the owner will see
the URL.

**Cloudflare Pages** - better if you are doing this at volume:

```bash
npx wrangler pages deploy ./out/sites/joes-plumbing --project-name joes-plumbing-demo
```

**All demos on one domain.** Once you are running this regularly, put every demo
under one domain you own, so links look like
`https://demos.yourstudio.com/joes-plumbing/`. Copy the `out/sites` directory to
a single Pages/Netlify project and deploy the whole folder. Then set
`demoBase` in `seller.json` and every generated email carries the right link
automatically.

Keep demos up for about two weeks. Taking them down when someone says no is
both good manners and a real reason to follow up.

## 3. The paid site, on their domain

1. **Register the domain in the client's name.** Cloudflare Registrar or
   Porkbun, at cost. Use their card if they will give it, their details if not.
   Never register a client's domain in your own name.
2. **Deploy the folder** to Cloudflare Pages or Netlify - same command as above,
   new project.
3. **Point the domain at it.** Both hosts walk you through DNS and issue an
   HTTPS certificate automatically. Allow up to an hour for propagation.
4. **Update `index.html`:** set the `<link rel="canonical">` to the real domain.
5. **Connect the contact form** (below).
6. **Test on a real phone** before you tell them it is live. Tap the call
   button, tap directions, submit the form.

## 4. Making the contact form deliver

The generated form falls back to opening the visitor's email app, which is
acceptable for a demo and not acceptable for a live site.

**Formspree** (works on any host): create a form at <https://formspree.io>, then
regenerate with the endpoint:

```bash
node scripts/generate-site.mjs --in ./out/prospects.json --index 0 \
  --form-endpoint https://formspree.io/f/xxxxxxxx
```

**Netlify Forms** (Netlify only): add `netlify` and `name="contact"` to the
`<form>` tag and remove the `data-mailto` attribute. Submissions appear in the
Netlify dashboard; set up an email notification so the owner actually sees them.

Whichever you use, send a test submission and confirm the owner received it.
A contact form that silently drops enquiries is worse than no form at all.

## 5. Google Business Profile

Do this for every client. It is often worth more to them than the website.

1. Search the business name on Google and claim the listing at
   <https://business.google.com>, or create it if none exists.
2. Add the new domain, phone, hours, service area and categories - the same
   details already in the generated site.
3. Add photos. Ask the owner for ten from their phone.
4. Show them how to ask customers for reviews. Do not write reviews.

Charge $150 for this as an add-on, or include it and use it as the reason your
price is not negotiable.

## Handing over

Give the client:

- The site files (the whole folder)
- Domain registrar login, in their name
- Host login, or an invitation to the project
- Form service login
- Google Business Profile access

Clients who know they can leave rarely do. Clients who feel locked in tell other
business owners about it.
