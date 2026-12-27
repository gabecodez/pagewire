# Pagewire

Turn a website into a local JSON API. Pagewire runs Chromium on your machine, reads the visible text you select and returns it to your app over HTTP. Use it for pages you're allowed to automate when a conventional API is unavailable.

[Website and interactive demo](https://gabecodez.github.io/pagewire/) · [Report a bug](https://github.com/gabecodez/pagewire/issues) · [MIT license](LICENSE)

## Quick start

Use Node.js 22 or newer, npm and Git.

```sh
git clone https://github.com/gabecodez/pagewire.git
cd pagewire
npm ci
npx playwright install chromium
npm start
```

On a bare Linux system, Chromium may need additional system packages. Playwright can install them with `npx playwright install --with-deps chromium`.

Run the curl command printed at startup in another terminal. It includes a temporary bearer token. Keep it private, including in shell history and screenshots. The built-in `GET /v1/stations` reads the sample directory bundled with Pagewire and works offline after installation.

```json
{
  "data": [
    { "name": "Pine Ridge", "elevation": "1,842 m", "status": "Online" },
    { "name": "Lake Echo", "elevation": "906 m", "status": "Offline" }
  ]
}
```

## Configure a site

Copy [pagewire.example.json](pagewire.example.json) to `pagewire.json` in the project root and restart Pagewire. This example reads the live demo site. Change the path at the end of the printed curl command to `/v1/directory`.

```json
{
  "directory": {
    "url": "https://gabecodez.github.io/pagewire/",
    "row": ".station",
    "fields": {
      "name": ".name",
      "elevation": ".elevation",
      "status": ".signal"
    }
  }
}
```

For your own site, inspect a repeated item in your browser. Set `row` to the CSS selector for that item. Each field maps a JSON key to a CSS selector **inside** each row. For example, a list of blog posts might use `article` for the row and `h2` for the title. Only the first matching child for each field is read. Missing or hidden fields return `null`.

- Use a trusted HTTPS URL and a route name starting with a lowercase letter, followed by lowercase letters, numbers or hyphens. The name `stations` is reserved.
- For pagination, add `"next": "a[rel=next]"` and `"pages": 3` alongside `row`. Pagewire follows same-origin links, pauses 1.5 seconds between pages and stops on a repeated link or at the page limit. The default is one page and the maximum is five.
- Each request returns up to 100 rows with up to 20 fields of 4,096 characters each. Results and failures are cached in memory for 60 seconds per route. Simultaneous reads of the same route share a single job.
- Restart after editing settings. The local configuration file is ignored by Git.

### Optional sign-in

For a configured route called `directory`, stop the running server and use the following command on a computer with a display.

```sh
npm run login -- directory
```

Sign in directly on the website in the new Chromium window. Return to the configured site in the original tab, then press Enter in the terminal. Keep the window open while working. Only that route reuses the signed-in browser context. Other routes run in fresh contexts. Stop Pagewire with Ctrl+C to discard the session. There is no saved login profile or password field in the configuration.

## Connect an app

Pagewire listens on `127.0.0.1:4317`. Set `PORT` to change the port. A fresh token is printed at each launch by default. For an integration, set the same `PAGEWIRE_TOKEN` environment variable in Pagewire and your server-side app. Use a long random secret of at least 24 printable ASCII characters without whitespace.

```js
const response = await fetch('http://127.0.0.1:4317/v1/directory', {
  headers: { Authorization: 'Bearer ' + process.env.PAGEWIRE_TOKEN }
})
if (!response.ok) throw new Error('Pagewire returned ' + response.status)
const { data } = await response.json()
console.log(data)
```

| Request or status | Meaning |
| --- | --- |
| `GET /v1` | List configured routes |
| `GET /v1/<route>` | Read a JSON object containing a data array |
| 401 / 403 | Missing or invalid token, unexpected host or browser origin |
| 404 / 405 | Unknown route or unsupported method |
| 429 | Another route is running. Wait before retrying. |
| 502 | Check site availability, login, page layout and selectors. |

## Scope and limitations

Pagewire is a local tool for trusted sites and clients. Keep it off public networks. The bearer token grants access to every configured route, including any signed-in data. The HTTP API accepts fixed route names only. Chromium still runs site scripts, follows redirects and loads third-party resources, so review URLs and selectors before running contributed configurations.

Check site rules, permissions and rate limits before use. A login alone does not establish permission to automate. Pagewire doesn't bypass paywalls, CAPTCHAs or access controls. Some sites block browser automation. There is no bundled X connector or guarantee of compatibility with X.

This version reads rendered HTML. Layout changes may break selectors. Infinite scrolling, button-based pagination, writes, shadow DOM and iframe extraction aren't supported. The public Pages playground uses the same field reader on sample data in your browser. The API runs on your own machine.

## Development

Run `npm test` after installing Chromium. Tests use the local directory and intercepted browser requests, including a simulated signed-in session. No third-party credentials are required.

The static site lives in [docs/](docs/). Preview it with `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`. Contributions with small reproducible fixtures are welcome. Remove account data, tokens and private URLs before opening an issue.

Pagewire is [MIT licensed](LICENSE). [Geist](docs/geist-LICENSE.txt) and [Geist Mono](docs/geist-mono-LICENSE.txt) are distributed under the SIL Open Font License.
