---
slug: agents
title: Use CI Treasure Hunt from your AI assistant
description: Ask Claude, ChatGPT, Grok, Gemini or any MCP-capable AI agent about Contact Improvisation events, teachers, venues and communities, and send in new events.
keywords: contact improvisation mcp server, ci treasure hunt ai assistant, contact improvisation events chatgpt, claude connector contact improvisation
ogImage: /opengraph-image.jpg
---

# Use CI Treasure Hunt from your AI assistant

CI Treasure Hunt has an MCP server: a connection that lets an AI assistant search this directory
directly instead of guessing from the web. Once it is connected, you can ask things like
"Which contact improvisation festivals are there in Portugal next spring?", "Who teaches at the
Breitenbush jam?" or "Where can I dance CI in Lisbon?" and get answers from the live listings,
with links back to the pages here.

Searching needs no account. The connection sees what this website shows publicly and nothing
else: no email addresses, no phone numbers, no group invite links. Those stay on the event and
community pages. Adding an event is the one thing that asks you to sign in (see below).

## The address

```
https://citreasurehunt.com/api/mcp
```

## How to connect it

- **Claude:** CI Treasure Hunt is in Claude's connector directory. Open
  [its directory page](https://claude.ai/directory/ci-treasure-hunt) and choose Connect, or find
  it under Settings, then Connectors, then Browse.
- **Grok:** go to grok.com/connectors, choose New Connector, then Custom, and paste the address.
- **Gemini:** in Gemini Spark, open Connected Apps and add the address as an MCP server.
- **ChatGPT:** with developer mode switched on, add the address as a connector under Settings.
- **Other agents:** any client that supports MCP over Streamable HTTP can use the address
  directly.

The menus move around as these apps change. If the steps above no longer match, look for
"connectors", "MCP" or "custom tools" in your assistant's settings.

## If your assistant answers from the web instead

Some assistants still reach for a web search first, even with the connection installed. Web
results for contact improvisation events are often a year old or mix in past editions. If the
answer looks like that, name the source in your question, for example "Use CI Treasure Hunt: which
CI festivals are there in Germany next summer?", and the assistant will query the directory
directly.

## What it can do

- Search upcoming events by country, city, dates, type and practice, or by what they offer, such as
  childcare, a sauna or a sliding scale
- Show an event's details: dates, place, prices, teachers, organizers, level and languages
- Find teachers, organizers and musicians, and show their profiles and upcoming events
- Find venues and local communities, the groups that run regular jams and classes
- Send an event for review: "Add this festival to CI Treasure Hunt" with a link (see below)

Contact improvisation is the default. Related practices are included when you ask for them: dance
improvisation, Authentic Movement, Axis Syllabus, Body-Mind Centering, ContacTango, water dance,
butoh and others. For example: "Which Authentic Movement retreats are coming up in Italy?"

## Adding an event

You can ask your assistant to add an event, for example "Add this workshop to CI Treasure Hunt"
with a link to its page. The first time, it asks you to sign in to CI Treasure Hunt (with Google
or an email link) and to allow the connection. Your assistant then checks that the event is not
listed yet, fills in the details from the event's own page and sends it in.

Nothing goes live right away. Every event sent this way is checked by a person before it is
listed, the same as one sent through [the submission form](/events/new).
You can disconnect your assistant at any time in its connector settings.

## What it cannot do

It does not book places or send messages, and it cannot change or remove listings. To fix
something, write to hello@citreasurehunt.com.
