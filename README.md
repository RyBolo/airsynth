# Airsynth

Play music in the browser by moving your hands in front of a webcam. Pinch to play notes, hold a fist to record a loop, then layer more on top.

![A hand pinches and moves to play notes, a fist records them as a loop, and a sideways slide picks a new sound](docs/demo.gif)

*The real app, played by simulated hands.*

**[Play it in your browser](https://rybolo.github.io/airsynth/)** with a webcam and Chrome or Edge, graphics acceleration on. No download needed.

## Run it yourself

You need [Node](https://nodejs.org) 20 or newer. There is nothing else to install.

On Windows, double-click `start.cmd`. Anywhere else, run `npm start` and open http://localhost:5177.

## Play

- **Right hand:** pinch thumb and index finger to play. Move up and down to change the note, and left or right for a darker or brighter tone.
- **Left hand:** raise it for more volume. Pinch for the next sound, or pinch and slide sideways to scroll through all eight.
- **Left hand signs, held briefly:** fist = record or finish a loop, two fingers = undo, three = pause or resume, rock horns = next beat.
- **Right hand signs, held briefly:** two fingers = octave up, three = octave down.
- **Mouse:** hold the button to play, scroll for volume. Keys 1 to 8 pick a sound.

A small strip along the bottom shows each hand sign and what it does. The **Moves** button lists every move and its key. In small windows the strip is hidden, so use **Moves** there.

## Loop

1. Hold a left fist until the bar under it fills (or press `R`). Recording starts on your first note.
2. Do it again to finish. The loop starts playing straight away, and the time spent holding the fist is trimmed off.
3. Do it once more to add a layer. A layer finishes by itself after one loop. You can have 8.

`U` undoes the newest layer. Layers keep the key, sound, volume and tone they were recorded with.

Your loop and settings are kept when you close or refresh the page, and the loop comes back paused. Undo also brings back a cleared loop. **Save WAV** downloads the loop as a sound file that repeats seamlessly.

## Beat

Pick a **Beat** at the top and set the tempo. While it's on, loops last whole bars, and **Snap** moves recorded notes to the nearest 1/4, 1/8 or 1/16 note. Live playing is never delayed. Changing the tempo changes the loop's speed too. If you already have a loop, the beat sets its tempo to fit.

## Key and scale

Pick a key and scale at the bottom. Every note you can reach is in that scale.

## Privacy

Video is processed on your computer and is never saved or sent. The page is blocked from contacting any other server.

## Develop

`npm test` runs the tests. Hand tracking is [MediaPipe](https://github.com/google-ai-edge/mediapipe), Apache 2.0, in `public/vendor`. The pinch and fist detection started in [No Hands Chess](https://github.com/RyBolo/nohandschess).

## License

[MIT](LICENSE). The bundled MediaPipe files keep their own [Apache 2.0 license](public/vendor/LICENSE).
