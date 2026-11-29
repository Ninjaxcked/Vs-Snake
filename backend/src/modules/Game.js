const { GameMap } = require('../modules/GameMap');
const { EventEmitter } = require('events');

class Game extends EventEmitter {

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
        this.dateStart = null;
        this.dateEnding = null;
        this.result = null; // GameResult; se llena al terminar (ver finish())
        const size = config.board.cellsPerPlayer * players.length;
        this.map = new GameMap(size, size, 1, {
            foodPerPlayer: config.food.perPlayer,
            maxPoison: config.poison.maxOnBoard,
            collisionPenalty: config.snake.collisionPenalty,
            poisonPenalty: config.poison.lengthPenalty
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
     * Restricciones: terminar la partida al llegar a 0 es parte de la condicion de victoria.
     */
    timeLeftSeconds() {
        if (this.mode.type !== 'time') return null;
        return Math.max(0, Math.ceil(this.mode.value * 60 - this.tickCount / this.movesPerSecond));
    }

    start() {
        if (this.status !== 'waiting' && this.status !== 'countdown') return;
        this.status = 'playing';
        this.dateStart = new Date().toISOString();
        this.timer = setInterval(() => this.eventPerTick(), this.tickMs);
    }

    stop() {
        clearInterval(this.timer);
        this.timer = null;
        this.status = 'finished';
    }

    changeDirection(nickname, key) {
        if (this.status == 'playing') return false;
        return this.map.identifyKey(nickname, key);
    }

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

    isOver() {
        if (this.mode.type == 'time') return this.timeLeftSeconds() === 0;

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

    finish() {
        if (this.result) return this.result;
        this.stop();
        this.dateEnding = new Date().toISOString();
        this.result = this.toResults();
        return this.result;
    }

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

        info.sort((snake, other) => other.length - snake.length);
        return info;
    }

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

            tier.push({position, ...player});
        }

        const players = tier.filter((player) => player.position === 1);
        const winners = players.map((player) => player.nickname);

        return {
            code: this.code,
            theme: this.theme,
            mode: {...this.mode},
            dateStart: this.dateStart,
            dateEnding: this.dateEnding ?? null,
            isDraw: winners.length > 1, winners, tier,
        };
    }

    statePlayers() {
        const info = [];
        for (const player of this.players.values()) {
            const snake = this.map.snakes.get(player.nickname);
            const body = snake.body.map(({ x, y }) => ({ x, y, color: player.color }));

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
            food: this.map.food.map(({ x, y }) => ({ x, y, color: null })),
            poison: this.map.poison.map(({ x, y }) => ({ x, y }))
        };
    }

}

module.exports = { Game };