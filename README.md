# ESPHome Medisana BS444 → Home Assistant

Read your **Medisana BS444** body composition scale with an ESP32 running ESPHome and get weight, body fat, body water, muscle mass, bone mass and calories (BMR) straight into Home Assistant. No VitaDock app, no cloud, no Raspberry Pi.

Tested on an **ESP32-C3 Super Mini** with ESPHome 2026.11. Should also work for the BS440, BS410 and BS430 (see [Other models](#other-models)).

## How it works

1. You step on the scale. When the measurement is done, the scale starts advertising over Bluetooth LE.
2. The ESP32 connects and enables indications on three characteristics: body composition (`0x8A22`), weight (`0x8A21`) and person (`0x8A82`).
3. The ESP32 writes `0x02` + the current time to the command characteristic (`0x8A81`).
4. The scale sends all stored measurements. The ESP32 only publishes the ones newer than the last one it saw, for the configured user.

> **Important:** the scale only sends data after indications on **all three** characteristics are on. Without `0x8A82` you get a connection, but no measurements.

## What you need

- A Medisana BS444 (or compatible) with at least one user profile set up via the VitaDock+ app. The scale only does body analysis for a known user.
- An ESP32 with BLE. An ESP32-C3 Super Mini works fine. Place it **close to the scale** (within about 1–2 m). BLE range through walls is poor.
- Home Assistant with the ESPHome integration.

## Installation

### 1. Find the MAC address of the scale

Wake the scale up (tap it or step on it) and scan with **nRF Connect** (Android/iOS) or your phone's Bluetooth settings. The scale shows up with a long hex name such as `0131XXXXXXXXXXXXXX` and offers service `78B2`.

On my scale the MAC address was hidden in the name, in reverse byte order (example values):

```
name:  0131XX 66 55 44 33 22 11
MAC:          11:22:33:44:55:66
```

nRF Connect also shows the MAC address directly under the device name.

### 2. Configure

1. Copy `medisana-bs444.yaml` to your ESPHome config folder.
2. Add the entries from `secrets.yaml.example` to your `secrets.yaml` (if you don't have them yet).
3. Set the substitutions at the top of the YAML:

| Substitution | Meaning |
|---|---|
| `scale_mac` | MAC address of your scale |
| `person` | User slot (1–8) on the scale whose measurements are published. Not sure? Leave it at `1`, set `logger` to `DEBUG`, weigh yourself and look at byte 13 of the `RAW 8A21` line. |
| `bs444_time` | `true` for BS444/BS410/BS430 (timestamps count from 2010-01-01), `false` for BS440 |

4. If you use a different board, change `board:` under `esp32:` and remove `output_power` under `wifi:` if you don't need it.

### 3. Flash and test

Flash the device, open the logs and weigh yourself **barefoot** until the full analysis is on the display. After a few seconds you should see:

```
[I][bs444]: New weight for person 1: 80.80 kg
[I][bs444]: New body analysis for person 1
```

The sensors then show up in Home Assistant under the ESPHome device.

On the very first connection the scale sends all stored measurements, so you will see a few older values in your history. After that, only new measurements are published.

## Sensors

| Sensor | Unit |
|---|---|
| Weight | kg |
| Body fat | % |
| Body water | % |
| Muscle mass | % |
| Bone mass | kg |
| Calories (BMR) | kcal |
| WiFi signal | dBm |

Measurements without body analysis (for example with socks on) only update the weight.

## Dashboard card with trend arrows

![Medisana scale card](card/preview.png)

This repository also has a Lovelace card that shows your weight, a weight trend line, fat, water, muscle, bone, BMI and calories, with an arrow per value that compares it with your **previous measurement**:

- green arrow: changed in the good direction (less fat, more water or muscle, lower BMI)
- red arrow: changed in the wrong direction
- grey arrow: unchanged (bone mass is always shown neutral)

The time of the last measurement is shown in the top right corner.

### 1. Trend sensors (Home Assistant package)

Home Assistant does not remember the previous value of a sensor, so the changes are calculated by [`homeassistant/medisana_bs444_trend.yaml`](homeassistant/medisana_bs444_trend.yaml). It adds:

| Entity | Meaning |
|---|---|
| `sensor.weegschaal_gewicht_verschil` | Weight change vs previous measurement (kg) |
| `sensor.weegschaal_vet_verschil` | Body fat change (%) |
| `sensor.weegschaal_water_verschil` | Body water change (%) |
| `sensor.weegschaal_spier_verschil` | Muscle mass change (%) |
| `sensor.weegschaal_bot_verschil` | Bone mass change (kg) |
| `sensor.weegschaal_bmi` | BMI |
| `sensor.weegschaal_bmi_verschil` | BMI change |
| `sensor.weegschaal_laatste_meting` | Time of the last measurement |
| `input_number.weegschaal_lengte` | Your height in cm (for the BMI) |

Each change sensor also has the attributes `laatste` (this measurement) and `vorige` (the previous one).

1. Enable packages in `configuration.yaml` if you haven't yet:
   ```yaml
   homeassistant:
     packages: !include_dir_named packages
   ```
2. Copy `medisana_bs444_trend.yaml` to your `packages` folder.
3. In that file, replace `sensor.bathroom_scale_weight` (in the trigger **and** under `variables:`) and the other `sensor.bathroom_scale_*` entity IDs with your own. You find them on the ESPHome device page in Home Assistant.
4. Restart Home Assistant and set your height in `input_number.weegschaal_lengte`.
5. Weigh yourself twice. The first measurement only stores the values; from the second one on you get changes.

How it works: the weight sensor has `force_update`, so every weighing triggers an update, even if your weight is exactly the same. One minute later (when the body analysis has arrived too) every value the scale reported in this measurement is compared with the stored value from the previous measurement. A measurement without body analysis (e.g. with socks on) only updates the weight and BMI; the other arrows keep their previous change. When the ESP32 reconnects and re-sends the last weight, this is ignored. Requires Home Assistant 2024.10 or newer.

### 2. The card

1. Copy [`card/medisana-scale-card.js`](card/medisana-scale-card.js) to `/config/www/medisana-scale-card.js`.
2. Add it as a resource: **Settings → Dashboards → ⋮ → Resources → Add resource**, URL `/local/medisana-scale-card.js`, type *JavaScript module*.
3. Refresh your browser and add the card (search for *Medisana Scale Card*), or use YAML:

```yaml
type: custom:medisana-scale-card
name: Freek
weight: sensor.bathroom_scale_weight
fat: sensor.bathroom_scale_body_fat
water: sensor.bathroom_scale_body_water
muscle: sensor.bathroom_scale_muscle_mass
bone: sensor.bathroom_scale_bone_mass
kcal: sensor.bathroom_scale_calories_bmr
```

The change sensors, BMI and last-measurement sensor default to the entity IDs from the package above. Other options:

| Option | Default | Meaning |
|---|---|---|
| `name` | weight sensor name | Name in the header |
| `subtitle` | `Medisana BS 444` | Text under the name |
| `weight_goal` | `lose` | `lose`, `gain` or `keep`: which direction of weight change is green |
| `history_days` | `30` | Days shown in the weight trend line |
| `show_graph` | `true` | Show the weight trend line |
| `language` | `nl` | `nl` or `en` |
| `weight_change`, `fat_change`, `water_change`, `muscle_change`, `bone_change`, `bmi`, `bmi_change`, `last_measurement` | package entities | Override if you renamed them |

Tap a value to open its history.

## Troubleshooting

| Symptom | Fix |
|---|---|
| No `Found device` in the logs | Move the ESP32 closer to the scale. Check the MAC address. |
| Connects, but no data | Check that all three characteristics show `Register for notify ... complete`. Try toggling `bs444_time`. |
| Data, but no sensors updated | Wrong `person`. Set the logger to `DEBUG` and check byte 13 of the weight packet (`FF` means the scale didn't recognise you as a user). |
| Body values are 0 | The scale did not do an analysis. Weigh barefoot and make sure your user profile exists on the scale. |
| ESP32-C3 Super Mini drops WiFi | Keep `output_power: 8.5dB`. |

## Protocol reference

Service `000078b2-0000-1000-8000-00805f9b34fb`:

| Characteristic | Properties | Content |
|---|---|---|
| `0x8A21` | indicate | Weight |
| `0x8A22` | indicate | Body composition |
| `0x8A82` | indicate | Person profile |
| `0x8A20` | read | Unknown |
| `0x8A81` | write | Command |

**Command** (`0x8A81`): `02` + 4-byte little-endian timestamp (seconds since 2010-01-01 on BS444).

**Weight** (`0x8A21`, 19 bytes):

| Bytes | Field |
|---|---|
| 0 | `0x1D` |
| 1–2 | Weight × 100, little endian |
| 5–8 | Timestamp, little endian |
| 13 | User (1–8, `FF` = unknown) |

**Body composition** (`0x8A22`, 19 bytes):

| Bytes | Field |
|---|---|
| 0 | `0x6F` |
| 1–4 | Timestamp, little endian |
| 5 | User |
| 6–7 | kcal |
| 8–9 | Fat % × 10 (mask `0x0FFF`) |
| 10–11 | Water % × 10 (mask `0x0FFF`) |
| 12–13 | Muscle % × 10 (mask `0x0FFF`) |
| 14–15 | Bone mass kg × 10 (mask `0x0FFF`) |

**Person** (`0x8A82`): starts with `0x84`, followed by user, gender, age and height. Only used to trigger the transfer here.

## Other models

- **BS440**: set `bs444_time: "false"`.
- **BS410 / BS430**: should work like the BS444 (untested).
- Newer Medisana scales (BS A4x, BS 6xx) may use a different protocol.

## Credits

- [keptenkurk/BS440](https://github.com/keptenkurk/BS440): original Python implementation of the protocol.
- [openScale wiki: Medisana BS444](https://github.com/oliexdev/openScale/wiki/Medisana-BS444): characteristic overview and setup sequence.
- [Home Assistant community thread](https://community.home-assistant.io/t/integrating-the-medisana-bs440-bluetooth-enabled-bathroom-scale/24652)

## License

MIT
