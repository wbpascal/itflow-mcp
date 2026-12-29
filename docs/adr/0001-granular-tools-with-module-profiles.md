# Granular flat tools with configurable module profiles

ITFlow's `api/v1/` spans ~25–28 resource types across CRM, Support, IT Documentation, Billing, and Operations. Exposing all actions as granular tools at once produces 100+ tools and bloats LLM context, while collapsing them into multiplexed domain tools requires large `oneOf`/`anyOf` discriminated unions that hurt tool-calling reliability across MCP clients and blur read/write annotations. We will implement granular, flat-schema tools for each resource and gate which groups are registered at runtime via configurable module profiles (`ITFLOW_MODULES`), keeping tool schemas simple, MCP `readOnlyHint`/`destructiveHint` annotations exact, and active context bounded.

## Amendment (2026-12-29): on-demand loading and the Core Preset

Modules alone no longer keep context bounded: the default profile (`clients,support,docs`) registers 156 tools, roughly 47k tokens of definitions, and even `clients,support` registers 71. Most major agent harnesses now load MCP tool definitions on demand, which makes a large granular surface cheap, so we keep the granular design and the default profile. For harnesses that still load every tool up front, we add an opt-in Core Preset of at most 40 tools, selected with the reserved value `core` in `ITFLOW_MODULES` and combinable with Modules (`core,billing`). Safety tiers (ADR-0002) apply to it unchanged.

We rejected shrinking the default profile or splitting `docs`, because either would hide tools from the harnesses that handle them well, and merging tools into multiplexed ones for the reasons given above.
