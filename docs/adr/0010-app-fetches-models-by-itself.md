# The app fetches every Model by itself after install

Changes the "files the learner downloads once through the Model manager" part of ADR 0007.

Once Fukikae is installed, every feature must work with nothing else to install or look for. Up to 0.4.2 captions, translation and voice each waited for the learner to press a download button, and the voice only had one in Settings.

At first launch the app downloads all three Models (1.57 GB) by itself, one after another, while the learner studies. The installer stays at about 180 MB.

## Considered

- Put the Models in the installer (about 1.75 GB): one download and it works offline from the first minute, but every update would carry them again, and a larger translation Model later would pass GitHub's 2 GiB limit for a release file.
- Keep asking per Model: rejected, that is the step the learner should not have.

## Consequences

- The first launch needs the network, and captions, translation and voice wait for their Model.
- A Model the learner removed or paused is held by a marker file and never comes back by itself. A general pause also survives a restart.
- The download starts without asking on metered connections too; the bar with its pause button is always visible while it runs.
