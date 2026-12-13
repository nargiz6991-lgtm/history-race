# HISTORY RACE – ТАРЫХ ТАЙМАШЫ

**Тарыхты бил – жарышта жең!** A 3D multiplayer racing quiz for history lessons. The teacher puts the race on a projector. Students join from their own phones, tablets or laptops using a 6-digit code, pick one of 20 sports cars in a 3D showroom, and race by answering history questions.

---

## 1. What is inside

| Part | File(s) |
|---|---|
| Game server (real-time, checks answers, scores, game codes, question bank, stored results) | `server.js`, `seed-bank.js` |
| Main page and every screen | `public/index.html`, `public/css/style.css` |
| Screen logic for teacher and student | `public/js/app.js` |
| 3D race track (Three.js): night circuit, grandstands with crowd, light towers, neon barriers, start/finish gantry with start lights, overtaking cars, boost flames, camera modes | `public/js/race3d.js` |
| 20 procedural 3D sports cars (clear-coat paint, glass, rims, calipers, lights, wings) and their thumbnails | `public/js/cars.js` |
| 3D showroom with a turntable | `public/js/showroom.js` |
| Synthesised engine, boost, countdown and result sounds | `public/js/audio.js` |
| Fireworks and confetti | `public/js/fx.js` |

### Features
- **Main screen**: title, subtitle and 4 buttons over a live 3D race running in the background.
- **Teacher**:
  - Each new game gets a unique 6-digit code, a QR code and a join link.
  - Grades 5–11 plus 7(12) (7th grade of the 12-year school), a topic, laps (1/2/3/5), race speed (time per question 30/20/12 s) and difficulty (easy ×1.5 time; hard ×0.75 time and −20 points for a wrong answer).
  - Optional auto-advance to the next question.
  - Unlimited questions: add, edit, delete and reorder them, and set the time for each one.
  - A reusable **question bank** on the server: load a set to add to or replace your questions, save the current questions as a set, delete sets. 7 starter sets in Kyrgyz are included, among them 40-question sets for grade 11 (Kyrgyz and world history, 20th–21st centuries), grade 10 (ancient world history) and grade 7(12) (Ancient Egypt, Mesopotamia, Ancient Greece, Hellenism, Ancient Rome).
  - The teacher sees every student who has joined and can remove a student.
  - Race controls: Start, Pause/Resume, Reveal answer, Next question, Finish, camera modes, full screen, sound on/off.
  - A drawer with the live ranking of all students, showing who has answered.
- **Students**:
  - Join with the code and their full name only. No registration, no password.
  - A duplicate name in the same game is rejected (case and spacing are ignored). A refresh or reconnect brings the student back to their own place.
  - 20 cars, each with 5 paint colours. Cars are **never locked**: any number of students can pick the same car.
  - Big A/B/C/D answer buttons and a countdown bar.
  - A correct answer shows a green turbo screen with sound and vibration. A wrong answer shows a red screen.
  - Each student sees a small live 3D race, the top 5, their own place and their score.
- **Race screen (projector)**:
  - The **top 5 cars are shown live on the track** with labels: place, name, car, progress % and number of correct answers.
  - An animated top-5 board with gold, silver and bronze places.
  - An animated speedometer, a lap counter, a timer ring and the number of students who have answered.
  - The current question appears on screen. The correct option is only highlighted after the reveal.
  - A 3-2-1-GO countdown with real start lights on the gantry.
  - Correct answers move cars forward with flames. Wrong answers leave the car where it is. **Nobody is eliminated.**
- **Ranking**:
  1. More correct answers.
  2. If correct answers are equal, less total answer time ranks higher.
  3. Then, whoever gave their last correct answer earlier.

  Score = 100 per correct answer + a speed bonus of up to 50.
- **Final results**: an animated podium with gold, silver and bronze trophies, places 4–5, fireworks, confetti and a fanfare. Below it is the **complete ranking of every student**: place, name, car image, correct, incorrect, score and time. Students also see their own place.
  - Buttons: Кайра ойнотуу (same students, scores reset), Жаңы оюн (new game), Натыйжаларды жүктөө (Excel-compatible CSV) and Рейтингди көрүү.
- **Натыйжалар** (main menu): the last 300 finished races are stored on the server and can be opened again.
- **Responsive**: works on phones, tablets, laptops, desktops, projectors and interactive whiteboards. Full-screen mode is available.

---

## 2. Multiplayer, security and data — and why there is no Firebase

The brief asked for Firebase "**or an equivalent**". This app uses its own small **Node.js + Socket.IO server** instead. A real server is needed to meet the security rules in the brief:

- **Answers are checked only on the server.** Correct answers are kept on the server. A student's device never receives them before the question closes, at the moment of the reveal.
- **Students cannot change their scores.** A student's device only sends `{question number, chosen option}`. The server works out correctness, time, score, progress and ranking. It only accepts one answer per student per question, and only while the question is open.
- **Anonymous joining**: each device gets a random ID kept in its browser storage. No account is needed.
- **Teacher authorisation**: creating a game returns a secret teacher token, and every control action requires it. You can also set `TEACHER_PIN` so that only teachers can create games or open the question bank.
- **Real-time sync**: every device sees the same game state, timer, live top 5 and boosts at the same moment. The server's clock is used for the timer.
- **Storage**: `data/bank.json` holds the question bank and `data/results.json` holds the final results. Both are created automatically.

Doing the same on Firebase would need Cloud Functions (paid Blaze plan) for server-side checking. Without them, the correct answers would have to be readable by browsers. A single Node server runs free or cheaply anywhere and needs no database to set up.

> The game state lives in the server's memory. If the server restarts during a race, that race is lost. The question bank and saved results are kept on disk.

---

## 3. Run it locally (on one computer or a school network)

You need **Node.js 18 or newer**.

```bash
npm install
```

```bash
npm start
```

Then open `http://localhost:3000`.

Students on the same Wi-Fi can use `http://<teacher-computer-IP>:3000`. To find the IP, run `ipconfig` on Windows or `ifconfig` on Mac/Linux. You may need to allow Node.js through the firewall.

### Settings (environment variables)
| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `TEACHER_PIN` | *(empty)* | When set, a PIN is needed to create games and use the question bank. **Recommended on the internet**, otherwise any visitor could open the bank and read its answers. |
| `DATA_DIR` | `./data` | Folder for `bank.json` and `results.json` |

Example:

```bash
TEACHER_PIN=4821 npm start
```

---

## 4. Put it on the internet (students on any device, anywhere)

The app is a single Node.js web service, and WebSockets must be allowed. Pick one option.

### A) Render.com (simple, free)
1. Push this folder to a GitHub repository.
2. Open `https://render.com/deploy?repo=https://github.com/<your-account>/<repository>` (or in Render: **New → Blueprint** and select the repository). `render.yaml` is detected automatically.
3. Enter a `TEACHER_PIN` when Render asks for it, then press **Deploy**.
4. After 2–3 minutes you get a link like `https://history-race-xxxx.onrender.com`. That link opens the game directly; the teacher screen also shows a QR code.

On the free plan the service sleeps after 15 minutes without visitors (the first visit then takes about a minute), and the question bank and results reset when it restarts. To keep them, use a paid plan with the disk shown in the comments of `render.yaml` and set `DATA_DIR=/var/data`.

### B) Railway / Fly.io / any Docker host
```bash
docker build -t history-race .
```

```bash
docker run -d -p 80:3000 -e TEACHER_PIN=4821 -v history-race-data:/app/data --name history-race history-race
```

### C) Your own VPS (Ubuntu)
```bash
sudo npm i -g pm2
```

```bash
TEACHER_PIN=4821 pm2 start server.js --name history-race
```

Put Nginx with HTTPS in front of it, and keep these lines in the `location /` block so WebSockets work:
```
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
proxy_set_header Host $host;
proxy_pass http://127.0.0.1:3000;
```

Health check: `GET /healthz`.

---

## 5. How to play a lesson
1. **Teacher**: open the site on the projector computer and press **Оюн түзүү**. Choose the grade, topic, laps, speed and difficulty.
2. Add questions, or press **📚 Суроолор банкы** and then **Алмаштыруу** to load a set. Press **💾 Банкка сактоо** to keep your own set for next time.
3. **Students**: scan the QR code or open the site, press **Оюнга кошулуу**, enter the code and their full name, then choose a car and colour in the showroom.
4. When the students appear in the list, press **▶ Жарышты баштоо**. A 3-2-1-GO countdown runs.
5. During each question:
   - Students answer on their devices. The question closes when the time runs out or when everyone has answered.
   - Press **✔ Жоопту ачуу** to close a question early.
   - Press **⏭ Кийинки суроо** to move on. With auto-advance turned on, this happens by itself after 6 seconds.
   - **⏸** pauses the timer. **🏁 Финиш** ends the race at any time.
6. After the last question, the victory ceremony and the full ranking appear. From there you can download the CSV, replay, or start a new game.

---

## 6. About the cars
The 20 cars are modelled in code with Three.js, in the proportions of the named models: shape, roof height, wing, LED bars, intakes and five colours each. No third-party photos or 3D files are included, because the manufacturers' photos and most car models on the web are copyrighted.

**To use licensed 3D models** (GLB/GLTF), for example ones you have bought:
1. Copy the files to `public/models/`.
2. List them in `public/models/manifest.json` by car number (0 = Revuelto … 19 = Artura):
   ```json
   { "0": "lamborghini_revuelto.glb", "3": "porsche_911_gt3_rs.glb" }
   ```
3. Body materials whose name contains `paint` or `body` are repainted with the student's chosen colour. Models are scaled to the real car length automatically. Cars without a model keep the procedural version.

Car names are used only to identify the models. They do not imply any link with or endorsement by the manufacturers.

---

## 7. Notes
- Tested with Chrome, Edge and Firefox. Phones need a browser with WebGL, which almost every phone from the last 6–7 years has.
- Sound starts after the first tap, because browsers require it.
- The teacher's browser remembers the game. If you refresh or close the tab, use **↩ Мугалим: оюнду улантуу** on the main screen to return to the same game. Students reconnect automatically, or with **↩ Окуучу: оюнга кайтуу**.
- Up to 200 students per game.
