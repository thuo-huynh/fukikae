# 002 · Subtitle parsing and language detection in core

Milestone: M1
Blocked by: 001

## Scope

Parse SRT, ASS/SSA, VTT into Lines (spec 5.1). Detect ja vs vi per file. Pure functions with fixture tests.

## Done when

Tests cover multi-line cues, ASS tags, VTT headers, BOM, CRLF; detection right on JA, VI and mixed fixtures.
