# HaCasa Nova (fork)

This is a fork of [HaCasa Nova by Damian Eickhoff](https://github.com/damianeickhoff/HaCasa). See the original project for installation, documentation and support.

The changes below are on top of HaCasa Nova 3.2.0.

## Added

### Your own pages

- **Pages with columns.** Make extra pages with their own name, icon and address (`/-/page/<address>`), in the top bar, under More or only reachable through a link. Add them under Settings > Pages > Your own pages.
- **Columns on the home page and rooms.** Either can swap its row of cards for columns: gear > Cards > Page with columns. The cards are kept if you switch back.
- **Blocks.** Small tiles, headings, clock, current weather, daily and hourly forecast, wind, thermostat, garage door, graph, number with + and −, list, camera picture, camera stream, NWS alerts, weather radio and any HaCasa card. In edit mode, tap a block to change it and drag it by its handle.
- **Colors by value.** A tile or list can turn yellow, red, green or blue at a value you set, or when it differs from another entity.
- **Thermostat requests through a helper.** With a request helper set, + and − change that `input_number` and never the thermostat. Your own automation passes the request on.
- **Rooms out of the top bar.** The bar then shows only Home and your own pages. The rooms still exist.

### Lights and covers

- **Dimming on or off per light card.** Turned off, the card only switches the light on and off.
- **Custom brightness steps per light card.** Up to six percentages instead of 25, 50, 75 and 100.
- **Position control on or off per cover card.** Turned off, the card only offers open, stop and close, for example for a garage door.

### Thermostats

- **Mode colors.** An optional color for each HVAC mode button, such as red-orange for heat and blue for cool.
- **Hide a mode while an entity is on.** For example, a winter switch that hides cooling.

### Cameras and values

- **WebRTC playback for camera cards.** Needs the [WebRTC Camera](https://github.com/AlexxIT/WebRTC) integration.
- **Camera stream card.** Plays an existing go2rtc stream by its name, without a camera entity. The icon shows only until there is a picture. Add it to a page with Add card > Camera stream. It also needs the WebRTC Camera integration.
- **Prefer RTC.** An option for both kinds of WebRTC camera card. RTC is used whenever it has a picture, even if only MSE has sound. If RTC fails, the card stays on MSE.
- **`input_number` support in the value card.** The value is shown, not changed.

### Weather alerts

- **NWS alerts.** The `nws_alerts` integration works as a source of weather warnings. The bar at the bottom of the home page and the rooms shows each active warning in turn, in the color of its severity.
- **Weather radio.** While an alert is being broadcast on NOAA Weather Radio, it takes over the bottom bar on every page. You choose the entities that report the broadcast.

### Top bar, pills and widgets

- **Custom chips in the top bar.** Your own buttons next to the clock: a switch, a scene or a reading.
- **Hide the More and Search buttons.** Each has its own setting.
- **A color per status pill.**
- **Widgets that take turns.** A page's widgets can rotate at an interval you set.

### Rooms and users

- **Leave a card out of the room count.** The card no longer adds to the number next to the room's name or affects the order of active rooms.
- **Turn off editing for specific users.** Admins choose who can use the dashboard but not change it. Needs Home Assistant 2025.12 or newer.
- **Page editing without an administrator account.** Holding a page title opens edit mode for everyone, so they can add, remove and reorder the cards on their own dashboard. Settings of the whole house stay with admins, and users whose editing is turned off stay locked.

## Fixed

- **Name and subtitle options on camera cards.** Turning them off had no effect. The "State in the corner" option is gone for cameras, because a camera card has no state there: the subtitle shows it.
- **"Since" times after a restart.** Cards showed the time Home Assistant restarted, or a device briefly dropped out, instead of when the state really changed.
