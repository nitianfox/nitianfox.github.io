---
title: How This Site Is Built
pubDate: 2023-09-01
description: "How a Markdown post becomes a page, an archive entry, and a search result on the bilingual NTFOX website."
category: Site
image: ""
draft: false
slugId: how-this-site-works
pinTop: 1
---

A reader might open this post from the home page, find it by year in the archive, or search for a phrase in the text. I maintain one Markdown file per language. The build turns each file into a page and connects it to all three entry points.

## What goes here

The [portfolio](/en/works/) groups projects by discipline. [Photography](/en/photos/) keeps the images in each series together. The [archive](/en/archives/) lists published posts by year and lets readers combine categories.

A project card uses a thumbnail and a short subtitle. Its detail page has room for the design decisions, production notes, and images behind the work.

## Why static

My notes and photographs change when I publish an update. Astro can prepare the HTML and process images at that point, so a reader can open the resulting page without a database query.

That choice has a cost. Editing a source file requires a new build and deployment. Features that store visitor contributions, such as comments, would need a separate service. Comments are currently disabled.

<span id="under-the-hood-what-a-build-actually-does" class="scroll-mt-24"></span>

## From Markdown to a published page

### Files and languages

Each post has its own directory. This one contains two language versions.

```text
src/content/blog/how-this-site-works/
├── zh-cn.md
└── en.md
```

The YAML front matter records the title, publication date, summary, category, and pinning priority. The directory determines the URL. This post lives at `/blog/how-this-site-works/` in Chinese and `/en/blog/how-this-site-works/` in English. When an English translation is unavailable, readers can still open the Chinese original.

### Building and indexing

Running `pnpm build` generates article pages, paginated lists, and the archive. Astro also produces the [RSS feed](/rss.xml), [sitemap](/sitemap.xml), and [robots.txt](/robots.txt). A script handles the deployment path and records build information. Pagefind then indexes the completed pages in both languages.

When you search, the browser downloads the relevant index fragments and matches the query locally. Indexing article bodies keeps repeated summaries from the home page and archive out of the results.

### Interactions in the browser

swup fetches the destination page and replaces the main content while keeping the navigation and search controls in place. Svelte powers the article outline. A small inline script filters the archive, and all article links remain available with JavaScript disabled.

Images can show a gradient sampled from the original while they load. Tailwind CSS and custom styles define the layout, with shared color variables for light and dark themes.

<span id="deployment-plan" class="scroll-mt-24"></span>

## Publishing and checking a release

GitHub stores the source and its revision history. Updates to the main branch trigger separate builds for GitHub Pages and Cloudflare Pages. All three domains use `https://204041.xyz` for canonical URLs, the RSS feed, and the sitemap.

After a release, I compare the commit in `/build-info.json` on each domain with the intended revision. I then open a post from the home page and check search, language switching, and images. Moving the site also requires checking its domain and base path.

## What comes next

I will continue to document the choices, revisions, and limitations behind my projects. Browse the [archive](/en/archives/) or subscribe to the [RSS feed](/rss.xml) for updates.
