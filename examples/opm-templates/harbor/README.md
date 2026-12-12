# harbor: an example team template

A team template keeps what every product video of a team shares in one folder or git repository:
themes, scenes written in HTML, logo bumpers, music and a brand kit. `opm-template.json` names each
part; products use them as `"@harbor/<name>"`, and `"brandKit": "@harbor"` takes the whole brand kit.

This copy sits in `examples/opm-templates/`, so the examples next to it find it without installing.
In your own project, put the template in a git repository and run:

```sh
opm template add https://github.com/your-team/video-templates.git
```

| Reference | What |
| --- | --- |
| `"brandKit": "@harbor"` | `brand/brand.json`: Tidewren name and logo, the Harbor theme, music and the closing sting |
| `"theme": "@harbor/harbor"` | `themes/harbor.json` |
| `"file": "@harbor/warranty"` (in `customScenes`) | `scenes/warranty/warranty.html` |
| `"@harbor/sting"` (in `bumpers`) | `bumpers/logo-sting.mp4` |
| `"@harbor/loop"` (in `music`) | `music/loop.m4a` (made for these examples) |
