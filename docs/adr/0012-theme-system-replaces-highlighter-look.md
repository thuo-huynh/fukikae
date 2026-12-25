# A theme system replaces the "Bút dạ quang" look

Until 0.5 the app had one look, a highlighted notebook on white paper, with a dark variant. The learner asked for the freedom of their music app Kumo: many themes, an accent of their own, a glow behind the content, type and corner choices. The highlighter strokes only work on paper white, so they could not carry that.

A theme is now six colours and a kind, dark or light; quieter text, text on buttons and the three Grammar role colours are optional and worked out when missing. One pure module (`ui/src/themes.ts`) turns a theme and the learner's shared choices into CSS variables. It is the only place that knows colour values and the only place that computes contrast: quieter text, role colours and the accent used as text are moved towards black or white until they reach 4.5:1 on the background, the surface and the strongest point of the glow. Screens use the variables and never ask whether it is dark.

Grammar roles are underlines in the role's colour with the role's name below, instead of strokes behind the word, so they hold on every background and do not depend on colour alone.

The `theme` setting keeps its meaning (dark, light, follow Windows), so a choice made before survives the update; `theme_night` and `theme_day` name the theme for each. Who never chose starts dark, with the theme Đêm.

Code ideas come from Kumo (MIT, same author). Nothing is taken from its parts that came from ShadeTube.
