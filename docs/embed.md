# Put the chat on a website

Sample project, made-up data. This guide is for whoever looks after the website.

Add this line before the closing `</body>` tag:

```html
<script src="https://<your address>/embed.js"></script>
```

A "Book or ask" button appears in the bottom right corner. It opens a chat of up to 400 by 640 pixels.

![A plain website with the chat open in its corner](shots/widget.png)

**Before real customers use it:** the website chat gives each visitor a private copy of the made-up salon, and no staff see those chats. One shared diary for the website is not built. The [staff page](whatsapp.md#let-your-staff-in) shows only a connected WhatsApp number's chats. The live demo allows no other site, so try this on your own copy.

## Allow the site

Only sites you list can show the chat. In `wrangler.jsonc`, under `env.production`, put them in `ALLOWED_SITES`, separated by spaces: `https://` and the name, with no path and no slash at the end.

```json
"ALLOWED_SITES": "https://example.com https://www.example.com"
```

`https://example.com` and `https://www.example.com` are two sites. List both if you use both. Then put the app online again with `npm run deploy`. `SITE` must be the address the chat itself runs on.

## If your site limits scripts

Some sites send a Content-Security-Policy header. Yours must then allow the chat's address in `script-src` and in `frame-src`.

## What it can and can't touch

| | |
| --- | --- |
| Your page | The line adds one frame (a page inside your page) and changes its size. It reads nothing on your page |
| The chat | Your page's scripts can't read it. The browser keeps the two apart |
| Cookies | The chat itself sets none. The chat's key stays in the frame's own storage, and some browsers may clear it, which starts a new chat |

## If the chat doesn't appear

| What you see | Likely cause |
| --- | --- |
| An empty or refused box in the corner | The site is not in `ALLOWED_SITES`, or is there without `www` |
| Nothing at all | Your site's Content-Security-Policy blocks the script |
| "Book or ask" shows, but the chat doesn't start | `SITE` is not the chat's own address, or the bot check does not know that address |

## Not tried

The Cloudflare bot check has not been run in a frame on another site. Test it on yours before you rely on it.

The browser test is "the widget works inside an allowed site, and not another" in `e2e/demo.spec.ts`. The script is `src/screens/embed.js`.
