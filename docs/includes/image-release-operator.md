# Operator guide — build, capture, sign, and publish an SD image

This page is for **you** (the project operator), not kit buyers. Customers
download and flash from
[GitHub Releases](https://github.com/mohrt/PiWalletSV/releases)
([Download](../download.md) links there).

## Target

| | Zero | Pro |
|--|------|-----|
| **Hardware** | Raspberry Pi **Zero W / Zero WH** + Adafruit **4506** bonnet + **OV5647** | Raspberry Pi **3 Model B** + Waveshare **3.5 inch LCD (F)** + **OV5647** |
| **OS base** | Raspberry Pi OS **Lite 32-bit** (Bookworm or Trixie) | Raspberry Pi OS **Lite 64-bit** (Trixie) |
| **Provisioner** | `provision-pi.sh` (default `--product zero`) | `provision-pi.sh --product pro` |
| **Board slug** | `pi0` | `pro-pi3` |
| **Version tag** | `0.1.0-r3` → `v0.1.0-r3` | `0.1.0-r1` → `v0.1.0-r1-pro-pi3` |

- **Provisioner:** [`deploy/provision-pi.sh`](https://github.com/mohrt/PiWalletSV/blob/main/deploy/provision-pi.sh)
- **Published image:** ≤ 8 GiB uncompressed (fits 8 GB microSD; burns to larger cards too)

Sections 1 and 2 below walk through the Zero. The Pro uses the same
steps with `--product pro`; see [Pro image](#pro-image-pi-3-model-b-lcd-f).

## Payload rules (dev and production)

Every Pi tree — dev checkout (`~/PiWallet`) and sealed install (`/opt/piwallet`)
— must contain **only** the runtime firmware:

| Included | Excluded |
|----------|----------|
| `piwallet/`, `scripts/`, `deploy/`, `pyproject.toml` | `companion/`, `hardware/`, `docs/`, `tests/`, `releases/`, `site/`, dev caches, local vault state |

Canonical allowlist:
[`scripts/rsync-pi-includes.txt`](https://github.com/mohrt/PiWalletSV/blob/main/scripts/rsync-pi-includes.txt)
(copied by [`scripts/rsync-pi-payload.sh`](https://github.com/mohrt/PiWalletSV/blob/main/scripts/rsync-pi-payload.sh)).
Forbidden-path checks:
[`scripts/rsync-pi-excludes.txt`](https://github.com/mohrt/PiWalletSV/blob/main/scripts/rsync-pi-excludes.txt)

| Step | Tool | What it does |
|------|------|----------------|
| Workstation → Pi | [`scripts/sync-to-pi.sh`](https://github.com/mohrt/PiWalletSV/blob/main/scripts/sync-to-pi.sh) | `rsync` with excludes + `verify-pi-payload.sh` on the Pi |
| `--src` → `/opt/piwallet` | [`deploy/provision-pi.sh`](https://github.com/mohrt/PiWalletSV/blob/main/deploy/provision-pi.sh) | Same excludes + verify before venv install |
| Git clone fallback | `provision-pi.sh` | `prune-pi-payload.sh` then verify |

**Never** raw `rsync` the whole repo — use `sync-to-pi.sh` or
`scripts/rsync-pi-payload.sh` (allowlist).
**Never** provision from a tree that still contains `docs/`, `tests/`, or `companion/`.

## 1. Build the sealed root filesystem

### 1a. Flash a builder SD card

Raspberry Pi Imager → **Pi OS Lite 32-bit** → hostname, user, Wi‑Fi, SSH key.

### 1b. Sync source to the Pi (workstation)

From your Mac at a **known commit**:

```bash
./scripts/sync-to-pi.sh pisv@piwalletsv.local --prepare
```

This rsyncs with the allowlist, verifies the payload, optionally enables
getty@tty2, and reboots. **Does not change** ``config.txt`` — on a fresh
Imager SD card use **tty1** (default HDMI login) or SSH until seal.

```bash
./scripts/sync-to-pi.sh pisv@piwalletsv.local --prepare
```

Or skip ``--prepare`` and sync over SSH only:

```bash
./scripts/sync-to-pi.sh pisv@piwalletsv.local
```

After sync, provision from **tty1 or SSH** on a fresh card; use **tty2**
(``Ctrl+Alt+F2``) for the sealed ``--local`` provision step if you prefer
it over SSH.

For dev sync only (no image build), omit `--prepare`:

```bash
./scripts/sync-to-pi.sh pi@piwallet-builder.local --bootstrap
```

### 1c. Builder provision (keep SSH + radios)

On the Pi:

```bash
cd ~/PiWallet
sudo deploy/provision-pi.sh \
 --src "$(pwd)" \
 --release-version 0.1.0-r3 \
 --image-channel round1-zero-w \
 --keep-ssh --keep-radios
sudo reboot
```

`provision-pi.sh` rsyncs `~/PiWallet` → `/opt/piwallet` with the **same**
exclude file, runs `verify-pi-payload.sh`, then builds the venv and seals
everything except SSH/radios.

Let provisioning **finish** (banner: ``PiWalletSV provisioning complete``)
before rebooting. If Adafruit ``raspi-blinka.py`` / ``raspi-spi-reassign.py``
ask **REBOOT NOW?**, answer **n** — or use a tree where
``scripts/setup-bonnet-hardware.sh`` declines that prompt for you. Answering
**Y** mid-run reboots before ``piwallet-bonnet.service`` is installed.

### 1d. Factory QA

After reboot:

```bash
sudo bash /opt/piwallet/scripts/factory-smoke-test.sh --serial BUILD-001
```

### 1e. Seal the shipping image

After sync + `--prepare` (§1b), on **tty2** (not over SSH):

```bash
sudo bash ~/PiWallet/deploy/provision-pi.sh \
 --src ~/PiWallet \
 --local \
 --release-version 0.1.0-r3 \
 --image-channel round1-zero-w
sudo reboot
# Zero: bonnet shows disclaimer on tty1; no SSH; radios off.
# --local forces inline radio purge even if SSH_CONNECTION is inherited on tty2.
```

Provision from a local console so radio packages purge inline (purging
over SSH can hang). Re-flash a **fresh** SD if you previously ran a
builder provision with `--keep-ssh --keep-radios` (§1c).

Note **Image ID** from `/etc/piwalletsv-release` (or
`/opt/piwallet/RELEASE.json`) for `releases/releases.json`.

## 2. Capture, shrink, compress, and checksum (workstation)

Power off the Pi. Insert the SD into **your** reader on Mac/Linux, then run
the all-in-one script (capture → PiShrink → `xz` → `SHA256SUMS`):

```bash
# Beta (GitHub pre-release) — round1 Zero / Zero W = board pi0
./scripts/capture-sd-image.sh --version 0.1.0-r3 --board pi0 --maturity beta diskN

# Alpha (local only, never GitHub) — lands in images/alpha/
./scripts/capture-sd-image.sh --version 0.1.0-r3 --board pi0 --maturity alpha diskN

# GA / full release — no maturity suffix
./scripts/capture-sd-image.sh --version 1.0.0 --board pi0 diskN

# Already captured a raw .img? Skip dd:
./scripts/capture-sd-image.sh --version 0.1.0-r3 --board pi0 --maturity beta --from path/to/capture.img

# Add GPG detach-signatures for GitHub upload:
./scripts/capture-sd-image.sh --version 0.1.0-r3 --board pi0 --maturity beta diskN --sign
```

### Board slugs (filename)

Board slugs identify the **processor tier**, except `pro-pi3`, which is the Pro product on a Pi 3 Model B.

| `--board` | Hardware |
|-----------|----------|
| `pi0` | Pi Zero v1.3, Pi Zero W, Pi Zero WH — **round1 kits** |
| `pi02w` | Pi Zero 2 W *(future)* |
| `pi2` | Pi 2 Model B *(future)* |
| `pi4` | Pi 4 Model B, Pi 400 *(future)* |
| `pro-pi3` | Pro on Pi 3 Model B + Waveshare 3.5 inch LCD (F) |

Internal channel (`--image-channel round1-zero-w`) is separate from the public
board slug baked into the filename and `releases.json` `board` field.

### Filename convention

Pattern: `piwalletsv-{version}-{board}[-{maturity}].img.xz`

Same firmware revision can produce multiple captures. Use **board + maturity** in
the filename; use **Image ID** on the card (`/etc/piwalletsv-release`) to tell
builds apart.

| Maturity | Example (`pi0`) | GitHub? |
|----------|-----------------|---------|
| `alpha` | `piwalletsv-0.1.0-r3-pi0-alpha.img.xz` | Never — local QA only |
| `beta` | `piwalletsv-0.1.0-r3-pi0-beta.img.xz` | Pre-release / community beta |
| `release` | `piwalletsv-1.0.0-pi0.img.xz` | GA — no maturity suffix |

Pro beta filename: `piwalletsv-0.1.0-r1-pro-pi3-beta.img.xz`.

## Pro image (Pi 3 Model B + LCD F)

Use a **fresh** microSD card. Do not provision the dev Pi, and do not run this path without `--product pro`.

- **OS:** Raspberry Pi OS Lite **64-bit** (Trixie). Imager: hostname, user, Wi-Fi, SSH key.
- **Panel:** Waveshare 3.5 inch LCD (F). The provisioner writes `st7796s.bin` and the `mipi-dbi-spi` + `goodix` lines. It leaves `dtoverlay=vc4-kms-v3d` in place.
- **Service:** `piwallet-touch.service` runs `piwallet touch --device pi3-ws35f`. The boot helper `piwallet-panel-on` loads the panel driver, turns the backlight on, and starts scanout. HDMI tty1 stays a login console. Check the LCD with the HDMI cable unplugged.

Builder pass (SSH and radios stay up so you can smoke the card):

```bash
./scripts/sync-to-pi.sh pisv@HOST
```

On the Pi, from `~/PiWallet` (no `--bootstrap`):

```bash
sudo bash deploy/provision-pi.sh \
  --product pro \
  --src "$(pwd)" \
  --release-version 0.1.0-r1 \
  --image-channel pro-pi3 \
  --keep-ssh --keep-radios
sudo reboot
```

Unplug HDMI before that reboot. The LCD should show the splash, then the disclaimer. Plug the monitor back in only if the LCD stays dark. After reboot, run ``scripts/factory-smoke-test.sh`` (it detects ``PIWALLETSV_PRODUCT=pro``: touch service + camera; skips bonnet SPI/GPIO).

Seal a **re-flashed** card from the HDMI console (not over SSH). Omit `--keep-ssh` and `--keep-radios`, and pass `--local`:

```bash
sudo bash ~/PiWallet/deploy/provision-pi.sh \
  --product pro \
  --src ~/PiWallet \
  --local \
  --release-version 0.1.0-r1 \
  --image-channel pro-pi3
sudo reboot
```

Unplug HDMI before that reboot too. Power off once the disclaimer is on the panel. On the Mac:

```bash
./scripts/capture-sd-image.sh \
  --version 0.1.0-r1 --board pro-pi3 --maturity beta diskN --sign
```

The Mac's built-in SD slot is listed as an internal disk, so `diskutil list external` does not show it. Use `diskutil list` and pick the 32 GB disk with a `bootfs` partition.

Publish under tag `v0.1.0-r1-pro-pi3`. `v0.1.0-r1` is the first Zero round.

Alpha builds skip `releases/SHA256SUMS` and `releases.json` updates.

Output lands in `images/` by default (`images/alpha/` for alpha):

| File | Purpose |
|------|---------|
| `piwalletsv-0.1.0-r3-pi0-beta.img.xz` | Published image (example beta name) |
| `images/SHA256SUMS` | **Single-line** checksum file — upload this to the GitHub Release |
| `releases/SHA256SUMS` | **Cumulative** checksums for all releases — committed to the repo |
| `releases/releases.json` | `sha256` field updated automatically for the built version |
| `*.asc` | Detached signatures (with `--sign`) |

Each GitHub Release gets its own `SHA256SUMS` asset with one line (that release's
`.img.xz` only). The repo-root `releases/SHA256SUMS` lists every published image
so older versions stay verifiable from source control.

The script captures to an uncompressed `.img` first (not straight to `.xz`) so
PiShrink can resize partitions, then removes the `.img` after `xz` unless you
pass `--keep-img`.

PiShrink **expands the rootfs to the SD card on first flash** by default (one
automatic reboot, ~1–2 minutes extra before the disclaimer). Set
``PISHRINK_SKIP_AUTOEXPAND=1`` when capturing to skip expand (shrunk partition
only — fine for 8 GB cards, no extra reboot).

**Baked into the captured image** (keeps the post-expand boot fast):

| Done at provision (before `dd`) | Skipped on buyer first boot |
|--------------------------------|-----------------------------|
| Radio package purge inline (local console / `--local`) | No `apt purge` wait |
| cloud-init units masked | No cloud-init timeouts |
| Wi-Fi/BT firmware disabled + units masked | RF already off |
| App + venv in `/opt/piwallet` | No install step |

If provision ran over SSH without `--local`, ``radio-purge.pending`` may still
be in the image → first boot runs ``apt purge`` (60–120 s, no reboot).

On **macOS**, shrink runs PiShrink inside Docker (`--privileged`). On **Linux**,
install PiShrink natively or set `PISHRINK=/path/to/pishrink`.

Individual steps (if you need them):

```bash
./scripts/shrink-sd-image.sh images/piwalletsv-0.1.0-r3-pi0.img
xz -f -T0 images/piwalletsv-0.1.0-r3-pi0.img
shasum -a 256 images/piwalletsv-0.1.0-r3-pi0-beta.img.xz | tee images/SHA256SUMS
```

## 3. Publish GitHub Release

1. Tag the source commit: `git tag -s v0.1.0-r3 -m "Pi Zero W alpha r3 image"`
2. Create a [GitHub Release](https://github.com/mohrt/PiWalletSV/releases) `v0.1.0-r3`
3. Upload: `.img.xz`, `.img.xz.asc`, `SHA256SUMS`, `SHA256SUMS.asc`
4. Update [`releases/releases.json`](../../releases/releases.json) `sha256` field after upload
5. Only if the **signing key** rotated: update the fingerprint table in
   [`docs/security.md`](../security.md#release-key). Do **not** put version
   numbers or hashes on the Download docs page — GitHub Releases is the
   source of truth.

Both **piwalletsv.com** and **dev.piwalletsv.com** link to the same GitHub
Release pages; they do not republish asset lists.

## 4. Factory burn (full kits)

For each kit microSD (after the GitHub release is live):

1. Flash the matching image with Raspberry Pi Imager (**Use custom**):
   `piwalletsv-0.1.0-r3-pi0-beta.img.xz` (Zero) or
   `piwalletsv-0.1.0-r1-pro-pi3-beta.img.xz` (Pro)
2. Optional spot-check: boot once, run smoke test, then re-flash if you booted
3. Zero: ship with an **SD adapter**. Pro: ship with the card installed in the
   Pi. Either way the customer uses **their own** USB reader to re-flash.
4. Print the matching kit insert (Zero or Pro) from [Printables](../print/printables.md)

Tell every full-kit buyer: **re-flash from GitHub before funding** —
see [Verify your SD card](../user-manual.md#verify-sd-card-on-arrival).

## Dev vs production summary

| | Dev (`sync-to-pi.sh`) | Production (`provision-pi.sh`) |
|--|----------------------|-------------------------------|
| Destination | `~/PiWallet` | `/opt/piwallet` |
| Excludes | `rsync-pi-includes.txt` + `rsync-pi-payload.sh` | same allowlist |
| Verify | `verify-pi-payload.sh` after rsync | after rsync/prune, before pip |
| SSH / Wi‑Fi | unchanged | off unless `--keep-ssh` / `--keep-radios` |
| User | your login | `pwsv` (locked, no shell) + Imager login for console (e.g. `pisv`) |
