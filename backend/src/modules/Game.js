/**
 * Partida en juego: ciclo de movimiento, veneno, congelamiento, condicion de victoria
 * y estado para los clientes.
 *
 * El tiempo del juego se cuenta en ticks enteros: un segundo son movesPerSecond ticks.
 * Asi los intervalos del veneno y el congelamiento no dependen de la precision del temporizador
 * ni de sumar decimales, y se pueden probar llamando eventPerTick() directamente.
 *
 * Eventos (EventEmitter):
 *   'change' (state)        cambio algo fuera de un movimiento (alguien entro, esta listo, se fue...).
 *   'countdown' (seconds)   cada segundo de la cuenta regresiva: 3, 2, 1.
 *   'start' ({ startedAt }) la partida empezo.
 *   'tick' (events, state)  despues de cada movimiento; events es lo que devolvio GameMap.update().
 *   'over' (result)         una sola vez, cuando termina la partida; result es el GameResult.
 */
const { EventEmitter } = require('events');
const { GameMap } = require('./GameMap');

/** Tematica en la que la comida es de colores y cada segmento nuevo toma el color de la comida. */
const FRUIT_MIX_THEME = 'fruitMix';

class Game extends EventEmitter {

    /**
     * Objetivo: crear una partida con sus serpientes, la comida inicial y el reloj del juego.
     * Entradas: options {
     *             code (codigo de la partida), theme, mode ({ type: 'time' | 'length', value }),
     *             players ([{ nickname, color }]), config (config.json)
     *           }.
     * Salidas: instancia de Game en estado 'waiting'.
     * Restricciones: al menos 1 jugador; el tablero mide cellsPerPlayer · n por lado.
     *                Lanza error si no hay lugar para alguna serpiente.
     */
    constructor({ code, theme, mode, players, config }) {
        super();
        if (!Array.isArray(players) || players.length === 0) {
            throw new Error('La partida necesita al menos un jugador');
        }
        this.code = code;
        this.theme = theme;
        this.mode = { ...mode };
        this.config = config;
        this.status = 'waiting';
        this.tickCount = 0;
        this.movesPerSecond = config.snake.movesPerSecond;
        this.tickMs = 1000 / this.movesPerSecond;
        this.timer = null;
        this.nextTickAt = 0;
        this.dateStart = null;
        this.dateEnding = null;
        this.result = null; // GameResult; se llena al terminar (ver finish())
        const size = config.board.cellsPerPlayer * players.length;
        this.map = new GameMap(size, size, 1, {
            foodPerPlayer: config.food.perPlayer,
            maxPoison: config.poison.maxOnBoard,
            collisionPenalty: config.snake.collisionPenalty,
            poisonPenalty: config.poison.lengthPenalty,
            foodColors: theme === FRUIT_MIX_THEME ? config.fruitColors : []
        });
        this.players = new Map(); // nickname -> { nickname, color, connected, entered, ready }
        for (const { nickname, color } of players) {
            if (!this.map.addPlayer(nickname, nickname, color, config.snake.initialLength)) {
                throw new Error(`No hay lugar para la serpiente de ${nickname}`);
            }
            this.players.set(nickname, { nickname, color, connected: true, entered: false, ready: false });
        }

        this.defrostTicks = new Map(); // nickname -> tick en que se descongela
        this.collisionPile = [];       // quien choco contra quien, en orden
        this.poisonSpawnTicks = this.secondsToTicks(config.poison.spawnIntervalSeconds);
        this.poisonRelocateTicks = this.secondsToTicks(config.poison.relocateIntervalSeconds);
        this.freezeTicks = this.secondsToTicks(config.poison.freezeSeconds);
        this.map.addFood();
    }

    /**
     * Objetivo: convertir segundos del juego a ticks.
     * Entradas: seconds (numero >= 0).
     * Salidas: entero >= 0 (redondeado al tick mas cercano).
     * Restricciones: ninguna.
     */
    secondsToTicks(seconds) {
        return Math.max(0, Math.round(seconds * this.movesPerSecond));
    }

    /**
     * Objetivo: segundos que le faltan a una serpiente para descongelarse.
     * Entradas: nickname.
     * Salidas: entero >= 0 (0 si no esta congelada).
     * Restricciones: ninguna.
     */
    frozenSecondsLeft(nickname) {
        const until = this.defrostTicks.get(nickname);
        if (until === undefined) return 0;
        return Math.max(0, Math.ceil((until - this.tickCount) / this.movesPerSecond));
    }

    /**
     * Objetivo: segundos que le faltan a la partida en modo 'time'.
     * Entradas: ninguna.
     * Salidas: entero >= 0, o null en modo 'length'.
     * Restricciones: al llegar a 0 la partida termina (ver isOver()).
     */
    timeLeftSeconds() {
        if (this.mode.type !== 'time') return null;
        return Math.max(0, Math.ceil(this.mode.value * 60 - this.tickCount / this.movesPerSecond));
    }

    /**
     * Objetivo: marcar que un jugador entro al tablero (game:enter).
     * Entradas: nickname.
     * Salidas: true si el jugador es de esta partida.
     * Restricciones: se puede repetir; sirve tambien para volver despues de desconectarse.
     */
    enter(nickname) {
        const player = this.players.get(nickname);
        if (!player) return false;
        player.connected = true;
        player.entered = true;
        this.emit('change', this.toState());
        return true;
    }

    /**
     * Objetivo: marcar que un jugador esta listo (presiono la tecla u).
     * Entradas: nickname.
     * Salidas: true si se acepto.
     * Restricciones: solo en 'waiting', despues de entrar y una vez por jugador.
     *                Si ya estan listos todos, empieza la cuenta regresiva.
     */
    setReady(nickname) {
        const player = this.players.get(nickname);
        if (this.status !== 'waiting' || !player || !player.entered || player.ready) return false;
        player.ready = true;
        this.emit('change', this.toState());
        this.startCountdownIfReady();
        return true;
    }

    /**
     * Objetivo: marcar que un jugador se fue o se desconecto.
     * Entradas: nickname.
     * Salidas: true si el jugador es de esta partida.
     * Restricciones: su serpiente sigue en el tablero, pero detenida; si el jugador vuelve, la mueve
     *                con una flecha. Si la partida no ha empezado, deja de contar para la cuenta
     *                regresiva, para no bloquear a los demas.
     */
    disconnect(nickname) {
        const player = this.players.get(nickname);
        if (!player) return false;
        player.connected = false;
        if (this.status === 'waiting') {
            player.entered = false;
            player.ready = false;
        } else if (this.status === 'playing') {
            this.map.snakes.get(nickname).pause();
        }
        this.emit('change', this.toState());
        this.startCountdownIfReady();
        return true;
    }

    /**
     * Objetivo: saber si queda algun jugador conectado.
     * Entradas: ninguna.
     * Salidas: true si hay al menos uno.
     * Restricciones: ninguna.
     */
    hasConnectedPlayers() {
        return [...this.players.values()].some((player) => player.connected);
    }

    /**
     * Objetivo: empezar la cuenta regresiva si todos los jugadores conectados estan listos.
     * Entradas: ninguna.
     * Salidas: ninguna.
     * Restricciones: solo en 'waiting' y con al menos un jugador conectado.
     */
    startCountdownIfReady() {
        if (this.status !== 'waiting' || !this.hasConnectedPlayers()) return;
        const everyoneReady = [...this.players.values()].every((player) => !player.connected || player.ready);
        if (!everyoneReady) return;
        this.status = 'countdown';
        this.emit('change', this.toState());
        this.countdown(this.config.lobby.startCountdownSeconds);
    }

    /**
     * Objetivo: avisar cada segundo de la cuenta regresiva y empezar la partida al terminar.
     * Entradas: secondsLeft (segundos que faltan).
     * Salidas: ninguna.
     * Restricciones: solo en 'countdown'; stop() la cancela.
     */
    countdown(secondsLeft) {
        if (this.status !== 'countdown') return;
        if (secondsLeft <= 0) {
            this.start();
            return;
        }
        this.emit('countdown', secondsLeft);
        this.timer = setTimeout(() => this.countdown(secondsLeft - 1), 1000);
    }

    /**
     * Objetivo: empezar a mover las serpientes movesPerSecond veces por segundo.
     * Entradas: ninguna.
     * Salidas: ninguna.
     * Restricciones: solo desde 'waiting' o 'countdown'; llamar stop() para detener el ciclo.
     *                Las serpientes de los desconectados empiezan detenidas.
     */
    start() {
        if (this.status !== 'waiting' && this.status !== 'countdown') return;
        this.status = 'playing';
        this.dateStart = new Date().toISOString();
        for (const player of this.players.values()) {
            if (!player.connected) this.map.snakes.get(player.nickname).pause();
        }
        this.nextTickAt = Date.now() + this.tickMs;
        this.emit('start', { startedAt: this.dateStart });
        this.emit('change', this.toState());
        this.scheduleTick();
    }

    /**
     * Objetivo: programar el siguiente movimiento.
     * Entradas: ninguna.
     * Salidas: ninguna.
     * Restricciones: cada movimiento se programa segun la hora en que le tocaba al anterior, asi los
     *                atrasos del temporizador no se acumulan y 1 minuto de juego dura 1 minuto real.
     *                Si el servidor se detuvo mas de un movimiento, no intenta recuperarlos de golpe.
     */
    scheduleTick() {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            this.eventPerTick();
            if (this.status !== 'playing') return;
            this.nextTickAt = Math.max(this.nextTickAt + this.tickMs, Date.now());
            this.scheduleTick();
        }, Math.max(0, this.nextTickAt - Date.now()));
    }

    /**
     * Objetivo: detener la cuenta regresiva o el ciclo del juego.
     * Entradas: ninguna.
     * Salidas: ninguna.
     * Restricciones: la partida queda en 'finished' y ya no acepta movimientos. No calcula el resultado
     *                (eso lo hace finish()).
     */
    stop() {
        clearTimeout(this.timer);
        this.timer = null;
        this.status = 'finished';
    }

    /**
     * Objetivo: recibir el cambio de direccion de un jugador (game:direction).
     * Entradas: nickname, key ('up' | 'down' | 'left' | 'right').
     * Salidas: true si se acepto.
     * Restricciones: se ignora si la partida no esta en 'playing', si la direccion no es valida,
     *                si es un giro de 180° (con largo > 1) o si la serpiente esta congelada.
     */
    changeDirection(nickname, key) {
        if (this.status !== 'playing') return false;
        return this.map.identifyKey(nickname, key);
    }

    /**
     * Objetivo: avanzar un movimiento del juego.
     * Entradas: ninguna.
     * Salidas: arreglo de eventos del movimiento (ver GameMap.update()).
     * Restricciones: solo en 'playing'. Orden: descongelar, mover (choques, comida, veneno), congelar a
     *                quien comio veneno, hacer aparecer o mover veneno y revisar si la partida termino.
     */
    eventPerTick() {
        if (this.status !== 'playing') return [];
        this.tickCount += 1;

        for (const [nickname, until] of this.defrostTicks) {
            if (this.tickCount >= until) {
                this.map.snakes.get(nickname).recover();
                this.defrostTicks.delete(nickname);
            }
        }

        const events = this.map.update();
        for (const event of events) {
            const snake = this.map.snakes.get(event.snakeId);
            if (event.type === 'poison') {
                this.defrostTicks.set(event.snakeId, this.tickCount + this.freezeTicks);
            } else if (event.type === 'collision') {
                snake.lastCollision.tick = this.tickCount;
                this.collisionPile.push({
                    tick: this.tickCount,
                    nickname: event.snakeId,
                    type: event.collisionType,
                    with: event.againstId
                });
            }
        }

        if (this.poisonSpawnTicks > 0 && this.tickCount % this.poisonSpawnTicks === 0) {
            this.map.spawnPoison();
        }
        if (this.poisonRelocateTicks > 0 && this.tickCount % this.poisonRelocateTicks === 0) {
            this.map.movePoison();
        }

        // Si la partida termina en este tick, se congela el resultado antes de avisar a los clientes,
        // para que el ultimo game:state ya salga con status 'finished'.
        const over = this.isOver();
        if (over) this.finish();

        this.emit('tick', events, this.toState());
        if (over) this.emit('over', this.result);
        return events;
    }

    /**
     * Objetivo: revisar si ya se cumplio la condicion para terminar la partida.
     * Entradas: ninguna.
     * Salidas: true si se acabo el tiempo (modo 'time') o si alguna serpiente llego al largo
     *          objetivo (modo 'length').
     * Restricciones: no cambia el estado de la partida.
     */
    isOver() {
        if (this.mode.type === 'time') return this.timeLeftSeconds() === 0;

        if (this.mode.type === 'length') {
            for (const snake of this.map.snakes.values()) {
                if (snake.getLength() >= this.mode.value) {
                    return true;
                }
            }
            return false;
        }

        return false;
    }

    /**
     * Objetivo: terminar la partida y calcular su resultado.
     * Entradas: ninguna.
     * Salidas: GameResult.
     * Restricciones: si la partida ya habia terminado, devuelve el mismo resultado.
     */
    finish() {
        if (this.result) return this.result;
        this.stop();
        this.dateEnding = new Date().toISOString();
        this.result = this.toResults();
        return this.result;
    }

    /**
     * Objetivo: reunir las estadisticas finales de cada jugador.
     * Entradas: ninguna.
     * Salidas: arreglo de { nickname, color, length, foodEaten, poisonEaten, collisions },
     *          ordenado por largo de mayor a menor (en empate, por nickname).
     * Restricciones: ninguna.
     */
    infoPlayers() {
        const info = [];
        for (const player of this.players.values()) {
            const snake = this.map.snakes.get(player.nickname);
            info.push({
                nickname: player.nickname,
                color: player.color,
                length: snake.getLength(),
                foodEaten: snake.foodEaten,
                poisonEaten: snake.poisonEaten,
                collisions: snake.collisions
            });
        }

        // Con el mismo largo se ordena por nickname, igual que en la base de datos.
        info.sort((snake, other) => other.length - snake.length
            || (snake.nickname < other.nickname ? -1 : 1));
        return info;
    }

    /**
     * Objetivo: armar el resultado que se envia en game:over y se guarda en la base de datos.
     * Entradas: ninguna.
     * Salidas: objeto GameResult (ver docs/protocolo.md).
     * Restricciones: los jugadores con el mismo largo comparten posicion. Ganan todos los de la
     *                posicion 1; si son varios, es empate. Los nombres de los campos son los del
     *                protocolo: los usan GameRepository y el cliente.
     */
    toResults() {
        let position = 0;
        let len = null;
        const infoTier = this.infoPlayers();
        const tier = [];
        for (let i = 0; i < infoTier.length; i++) {
            const player = infoTier[i];

            if (player.length !== len) {
                position = i + 1;
                len = player.length;
            }

            tier.push({ position, ...player });
        }

        const winners = tier
            .filter((player) => player.position === 1)
            .map((player) => player.nickname);

        return {
            code: this.code,
            theme: this.theme,
            mode: { ...this.mode },
            isDraw: winners.length > 1,
            winners,
            players: tier,
            startedAt: this.dateStart,
            endedAt: this.dateEnding
        };
    }

    /**
     * Objetivo: armar la lista de jugadores del GameState.
     * Entradas: ninguna.
     * Salidas: arreglo con los datos, el cuerpo y las estadisticas de cada jugador.
     * Restricciones: ninguna.
     */
    statePlayers() {
        const info = [];
        for (const player of this.players.values()) {
            const snake = this.map.snakes.get(player.nickname);
            const body = snake.body.map(({ x, y }, i) => ({ x, y, color: snake.segmentColor(i) }));

            info.push({
                    nickname: player.nickname,
                    color: player.color,
                    connected: player.connected,
                    entered: player.entered,
                    ready: player.ready,
                    direction: snake.directionName,
                    length: snake.getLength(),
                    body: body,
                    foodEaten: snake.foodEaten,
                    poisonEaten: snake.poisonEaten,
                    collisions: snake.collisions,
                    stopped: snake.waiting,
                    frozenSecondsLeft: this.frozenSecondsLeft(player.nickname),
                    lastCollision: snake.lastCollision ? { ...snake.lastCollision } : null
            });
        }

        return info;
    }

    /**
     * Objetivo: armar el estado que se envia a los clientes en game:state.
     * Entradas: ninguna.
     * Salidas: objeto GameState (ver docs/protocolo.md).
     * Restricciones: ninguna.
     */
    toState() {
        return {
            code: this.code,
            theme: this.theme,
            mode: { ...this.mode },
            status: this.status,
            tick: this.tickCount,
            board: { width: this.map.columns, height: this.map.rows },
            timeLeftSeconds: this.timeLeftSeconds(),
            players: this.statePlayers(),
            food: this.map.food.map(({ x, y, color }) => ({ x, y, color: color ?? null })),
            poison: this.map.poison.map(({ x, y }) => ({ x, y }))
        };
    }

}

module.exports = { Game };
