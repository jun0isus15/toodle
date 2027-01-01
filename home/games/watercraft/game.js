const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
// HD 퀄리티 (안티앨리어싱 활성화)
ctx.imageSmoothingEnabled = true;

let WORLD_WIDTH = 2700;
let WORLD_HEIGHT = 2100;

window.onerror = function(msg, url, line, col, error) {
    const errDiv = document.createElement('div');
    errDiv.style.position = 'absolute';
    errDiv.style.top = '50px';
    errDiv.style.left = '50px';
    errDiv.style.color = 'red';
    errDiv.style.zIndex = '9999';
    errDiv.style.background = 'black';
    errDiv.style.padding = '10px';
    errDiv.innerText = `Error: ${msg}\nLine: ${line}\nStack: ${error ? error.stack : ''}`;
    document.body.appendChild(errDiv);
};

const uiAngle = document.getElementById('angle-display');
const uiPower = document.getElementById('power-bar');
const uiHp = document.getElementById('hp-bar');

// 픽셀 단위 설정
const PIXEL_SIZE = 4;

let keys = { w: false, a: false, s: false, d: false };
let mouse = { x: 0, y: 0, down: false };
let currentWeapon = 'missile';
let currentStage = 1;
let currentNationIdx = 0;
let isStageCleared = false;

// ==========================================
// 🐞 DEBUG MODE & AUTOMATED VERIFICATION ENGINE
// ==========================================
let isDebugMode = false;
const debugLogs = [];
const pendingVerifications = [];

function toggleDebugMode() {
    isDebugMode = !isDebugMode;
    const btn = document.getElementById('debug-toggle-btn');
    const panel = document.getElementById('debug-panel');
    if (!btn || !panel) return;
    if (isDebugMode) {
        btn.classList.add('active');
        btn.innerText = '🐞 DEBUG MODE [ON]';
        panel.classList.remove('hidden');
    } else {
        btn.classList.remove('active');
        btn.innerText = '🐞 DEBUG MODE [OFF]';
        panel.classList.add('hidden');
    }
}

function addDebugLog(type, inputDesc, actionDesc, status = 'VERIFIED') {
    const d = new Date();
    const timeStr = [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
    
    const logEntry = {
        id: Date.now() + Math.random(),
        time: timeStr,
        type: type,
        input: inputDesc,
        action: actionDesc,
        status: status
    };
    
    debugLogs.unshift(logEntry);
    if (debugLogs.length > 30) debugLogs.pop();
    
    renderDebugLogs();
}

function renderDebugLogs() {
    const container = document.getElementById('debug-log-list');
    if (!container) return;
    
    container.innerHTML = debugLogs.map(l => `
        <div class="debug-log-item ${l.status.toLowerCase().includes('fail') ? 'failed' : 'verified'}">
            <span class="debug-tag ${l.status.toLowerCase().includes('fail') ? 'failed' : 'verified'}">[${l.status}]</span>
            <span style="color:#aaa;">[${l.time}]</span> 
            <b style="color:#fff;">${l.input}</b> ➔ <span>${l.action}</span>
        </div>
    `).join('');
}

function clearDebugLogs() {
    debugLogs.length = 0;
    renderDebugLogs();
}

function verifyPendingActions() {
    for (let i = pendingVerifications.length - 1; i >= 0; i--) {
        const v = pendingVerifications[i];
        v.framesRemaining--;
        if (v.verify()) {
            pendingVerifications.splice(i, 1);
        } else if (v.framesRemaining <= 0) {
            addDebugLog(v.type, v.failInput || 'INPUT', v.failAction || 'Action failed to execute in time!', 'FAILED');
            pendingVerifications.splice(i, 1);
        }
    }
}


const TILT = 0.65;
let camera = { x: 0, y: 0 };


// ====================================================
// 민주주의 국가별 랜드마크 데이터셋 (스테이지별 민주주의 국가)
// ====================================================
const STAGE_NATIONS = [
    {
        country: "대한민국",
        flag: "🇰🇷",
        landmarks: [
            { name: "롯데월드타워", type: "lotte_tower" },
            { name: "경복궁 근정전", type: "gyeongbokgung" },
            { name: "N서울타워", type: "generic_tower", color: "#607d8b" },
            { name: "63빌딩", type: "generic_tower", color: "#ffd54f" },
            { name: "불국사", type: "generic_palace", color: "#8d6e63" },
            { name: "석굴암", type: "generic_monument", color: "#9e9e9e" },
            { name: "광안대교", type: "generic_bridge", color: "#90caf9" },
            { name: "한라산 백록담", type: "generic_nature", color: "#4caf50" },
            { name: "숭례문", type: "generic_palace", color: "#d32f2f" },
            { name: "DDP", type: "generic_monument", color: "#cfd8dc" },
            { name: "첨성대", type: "generic_tower", color: "#795548" }
        ],
        desc: "한반도 해역"
    },
    {
        country: "미국",
        flag: "🇺🇸",
        landmarks: [
            { name: "자유의 여신상", type: "statue_of_liberty" },
            { name: "백악관", type: "white_house" },
            { name: "골든게이트 브릿지", type: "generic_bridge", color: "#d32f2f" },
            { name: "엠파이어 스테이트 빌딩", type: "generic_tower", color: "#9e9e9e" },
            { name: "러시모어 산", type: "generic_nature", color: "#90a4ae" },
            { name: "그랜드 캐니언", type: "generic_nature", color: "#a1887f" },
            { name: "게이트웨이 아치", type: "generic_monument", color: "#b0bec5" },
            { name: "스페이스 니들", type: "generic_tower", color: "#ffffff" },
            { name: "워싱턴 기념탑", type: "generic_tower", color: "#eceff1" },
            { name: "링컨 기념관", type: "generic_palace", color: "#eceff1" },
            { name: "할리우드 사인", type: "generic_monument", color: "#ffffff" }
        ],
        desc: "미국 해역"
    },
    {
        country: "일본",
        flag: "🇯🇵",
        landmarks: [
            { name: "도쿄타워", type: "tokyo_tower" },
            { name: "후지산 & 에도성", type: "fuji_castle" },
            { name: "금각사", type: "generic_palace", color: "#ffd700" },
            { name: "오사카성", type: "generic_palace", color: "#80cbc4" },
            { name: "후시미 이나리 신사", type: "generic_monument", color: "#d32f2f" },
            { name: "히메지성", type: "generic_palace", color: "#ffffff" },
            { name: "도쿄 스카이트리", type: "generic_tower", color: "#cfd8dc" },
            { name: "이츠쿠시마 신사", type: "generic_monument", color: "#e53935" },
            { name: "센소지", type: "generic_palace", color: "#c62828" },
            { name: "헤이안 신궁", type: "generic_palace", color: "#ef5350" },
            { name: "도다이지", type: "generic_palace", color: "#5d4037" }
        ],
        desc: "일본 해역"
    },
    {
        country: "중국",
        flag: "🇨🇳",
        landmarks: [
            { name: "만리장성", type: "great_wall" },
            { name: "자금성", type: "forbidden_city" },
            { name: "천단공원", type: "generic_palace", color: "#1976d2" },
            { name: "동방명주탑", type: "generic_tower", color: "#e91e63" },
            { name: "병마용", type: "generic_monument", color: "#8d6e63" },
            { name: "포탈라궁", type: "generic_palace", color: "#eceff1" },
            { name: "이화원", type: "generic_palace", color: "#4caf50" },
            { name: "러산대불", type: "generic_nature", color: "#795548" },
            { name: "서호 뇌봉탑", type: "generic_tower", color: "#8d6e63" },
            { name: "광저우 타워", type: "generic_tower", color: "#b2ebf2" },
            { name: "황학루", type: "generic_palace", color: "#fbc02d" }
        ],
        desc: "중국 해역"
    }
];

function getStageNation(stageNum) {
    return STAGE_NATIONS[currentNationIdx];
}

// 스테이지별 적 함선 타입 풀 (스테이지가 올라갈수록 강력한 적 등장)
function getEnemyShipPool(stage) {
    if (stage <= 1) return ['frigate', 'frigate'];
    if (stage <= 2) return ['frigate', 'destroyer', 'corsair'];
    if (stage <= 3) return ['destroyer', 'corsair', 'cruiser'];
    if (stage <= 4) return ['cruiser', 'destroyer', 'battleship'];
    return ['cruiser', 'battleship', 'corsair'];
}

function spawnEnemies(stage) {
    enemies = [];
    const numEnemies = Math.min(2 + stage, 8); // Max 8 enemies
    const pool = getEnemyShipPool(stage);
    
    for (let i = 0; i < numEnemies; i++) {
        let ex, ey;
        let valid = false;
        while (!valid) {
            ex = 50 + Math.random() * (canvas.width - 100);
            ey = 50 + Math.random() * (WORLD_HEIGHT - 100);
            valid = true;
            // 섬이나 플레이어 주변을 피해서 스폰
            if (checkCollisionSquare(ex, ey, 24, 24, player.x - 100, player.y - 100, 200, 200)) valid = false;
            for (let island of islands) {
                if (checkCollisionSquare(ex, ey, 24, 24, island.x - 50, island.y - 50, island.w + 100, island.h + 100)) {
                    valid = false;
                    break;
                }
            }
        }
        
        // 함선 타입 랜덤 추첨
        const shipTypeName = pool[Math.floor(Math.random() * pool.length)];
        const shipType = SHIP_TYPES[shipTypeName];
        
        enemies.push({
            x: ex,
            y: ey,
            size: shipType.size,
            speed: shipType.speed,
            turnRate: shipType.turnRate,
            acceleration: shipType.acceleration,
            hp: shipType.maxHp,
            maxHp: shipType.maxHp,
            armor: shipType.armor,
            sightRange: shipType.sightRange,
            cooldownMult: shipType.cooldownMult,
            hullColor: shipType.hullColor,
            sailColor: shipType.sailColor,
            shipTypeName: shipTypeName,
            vx: 0, vy: 0,
            angle: Math.random() * 360,
            hullAngle: Math.random() * 360,
            targetHullAngle: Math.random() * 360,
            targetAngle: 0,
            preferredDist: shipTypeName === 'battleship' || shipTypeName === 'cruiser' ? 290 : shipTypeName === 'frigate' ? 180 : 230,
            cooldown: 60 + Math.floor(Math.random() * 60),
            maxCooldown: Math.max(60, Math.floor((180 - stage * 10) * shipType.cooldownMult))
        });
    }
}

function updateStage(newStage) {
    currentStage = newStage;
    currentNationIdx = Math.floor(Math.random() * STAGE_NATIONS.length);
    const nation = getStageNation(currentStage);
    const stageUI = document.getElementById('stage-display');
    if (stageUI) {
        stageUI.innerHTML = `STAGE ${currentStage} <span style="font-size:13px; color:#ffe066; margin-left:6px">${nation.flag} ${nation.country}</span>`;
    }
    generateIslands();
    spawnEnemies(currentStage);
}

function updateWeaponUI() {
    const slots = document.querySelectorAll('#weapon-bar .mc-slot');
    slots.forEach(slot => slot.classList.remove('active'));
    if (currentWeapon === 'missile')  if(slots[0]) slots[0].classList.add('active');
    if (currentWeapon === 'torpedo')  if(slots[1]) slots[1].classList.add('active');
    if (currentWeapon === 'heavy')    if(slots[2]) slots[2].classList.add('active');
    if (currentWeapon === 'rapid')    if(slots[3]) slots[3].classList.add('active');
    updateSidePanel();

    verifyPendingActions();

    if (isDebugMode) {
        const posEl = document.getElementById('debug-player-pos');
        const angEl = document.getElementById('debug-player-angle');
        const tgtEl = document.getElementById('debug-target-info');
        if (posEl) posEl.innerText = `PLAYER: (${Math.round(player.x)}, ${Math.round(player.y)}) | VEL: (${player.vx.toFixed(2)}, ${player.vy.toFixed(2)}) | SPEED: ${player.speed}`;
        if (angEl) angEl.innerText = `HULL: ${player.hullAngle.toFixed(1)}° | TURRET: ${player.angle.toFixed(1)}° | WEAPON: ${currentWeapon.toUpperCase()}`;
        if (tgtEl) tgtEl.innerText = `TARGET: (${Math.round(player.targetPoint.worldX)}, ${Math.round(player.targetPoint.worldY)}) | CHARGE: ${Math.round(player.chargeDist || 0)}px | STATUS: ${player.isCharging ? 'CHARGING' : 'READY'}`;
    }

}


function addMoveVerification(keyName, dx, dy) {
    const startX = player.x;
    const startY = player.y;
    if (pendingVerifications.some(v => v.key === keyName)) return;

    pendingVerifications.push({
        type: 'MOVE',
        key: keyName,
        framesRemaining: 15,
        failInput: `KEY PRESS [${keyName}]`,
        failAction: `Ship did not move!`,
        verify: function() {
            const movedDist = Math.hypot(player.x - startX, player.y - startY);
            if (movedDist > 0.4 || Math.hypot(player.vx, player.vy) > 0.1) {
                addDebugLog('MOVE', `KEY [${keyName}]`, `Ship moved ${movedDist.toFixed(1)}px (Heading: ${player.hullAngle.toFixed(1)}°, Vx: ${player.vx.toFixed(2)}, Vy: ${player.vy.toFixed(2)})`, 'VERIFIED');
                return true;
            }
            return false;
        }
    });
}

function selectWeapon(wType, el) {
    if (WEAPONS[wType]) {
        currentWeapon = wType;
        if (isDebugMode) addDebugLog('WEAPON', `SELECT WEAPON [${wType.toUpperCase()}]`, `Equipped: ${wType.toUpperCase()} (Range: ${WEAPONS[wType].range}px, Speed: ${WEAPONS[wType].speed})`, 'VERIFIED');
        updateWeaponUI();
    }
}

function selectPlayerShip(shipKey, el) {
    if (SHIP_TYPES[shipKey]) {
        playerShipType = SHIP_TYPES[shipKey];
        if (isDebugMode) addDebugLog('SHIP', `SELECT SHIP [${shipKey.toUpperCase()}]`, `Ship updated: ${SHIP_TYPES[shipKey].name} (Speed: ${SHIP_TYPES[shipKey].speed}, HP: ${SHIP_TYPES[shipKey].maxHp})`, 'VERIFIED');
        player.speed        = playerShipType.speed;
        player.turnRate     = playerShipType.turnRate;
        player.acceleration = playerShipType.acceleration;
        player.maxHp        = playerShipType.maxHp;
        player.armor        = playerShipType.armor;
        player.sightRange   = playerShipType.sightRange;
        player.size         = playerShipType.size;
        player.hp           = playerShipType.maxHp;

        const slots = document.querySelectorAll('#ship-bar .ship-slot');
        slots.forEach(s => s.classList.remove('active'));
        if (el) {
            el.classList.add('active');
        } else {
            const keys = ['frigate', 'destroyer', 'cruiser', 'battleship', 'corsair'];
            const idx = keys.indexOf(shipKey);
            if (idx !== -1 && slots[idx]) slots[idx].classList.add('active');
        }

        updateSidePanel();

    verifyPendingActions();

    if (isDebugMode) {
        const posEl = document.getElementById('debug-player-pos');
        const angEl = document.getElementById('debug-player-angle');
        const tgtEl = document.getElementById('debug-target-info');
        if (posEl) posEl.innerText = `PLAYER: (${Math.round(player.x)}, ${Math.round(player.y)}) | VEL: (${player.vx.toFixed(2)}, ${player.vy.toFixed(2)}) | SPEED: ${player.speed}`;
        if (angEl) angEl.innerText = `HULL: ${player.hullAngle.toFixed(1)}° | TURRET: ${player.angle.toFixed(1)}° | WEAPON: ${currentWeapon.toUpperCase()}`;
        if (tgtEl) tgtEl.innerText = `TARGET: (${Math.round(player.targetPoint.worldX)}, ${Math.round(player.targetPoint.worldY)}) | CHARGE: ${Math.round(player.chargeDist || 0)}px | STATUS: ${player.isCharging ? 'CHARGING' : 'READY'}`;
    }

    }
}

const player = {
    x: 100,
    y: 300,
    vx: 0,
    vy: 0,
    speed: 1.45,
    turnRate: 0.13,
    acceleration: 0.15,
    angle: 0,
    targetAngle: 0,
    hullAngle: 0,
    targetHullAngle: 0,
    hp: 120,
    maxHp: 120,
    armor: 0.15,
    sightRange: 1800,
    cooldown: 0,
    maxCooldown: 30,
    power: 0,
    isCharging: false,
    chargeDist: 0,
    targetPoint: { worldX: 500, worldY: 300, dist: 400, clampedDist: 400, hasTarget: true },
    coins: 0,
    size: 24
};
// hp 초기화는 playerShipType 선언 후에 합니다

let islands = [];
function generateIslands() {
    islands = [];
    islandCanvas.width = WORLD_WIDTH;
    islandCanvas.height = WORLD_HEIGHT * TILT;
    let islandCount = 8 + Math.floor(Math.random() * 4);
    for (let i = 0; i < islandCount; i++) {
        islands.push({
            x: Math.random() * (WORLD_WIDTH - 300) + 150,
            y: Math.random() * (WORLD_HEIGHT - 300) + 150,
            w: 120 + Math.random() * 100,
            h: (120 + Math.random() * 100) / TILT
        });
    }

    islands.sort((a, b) => (b.w * b.h) - (a.w * a.h));
    const nation = getStageNation(currentStage);
    
    // 섬마다 랜드마크를 모두 추가 (셔플하여 중복 방지)
    let shuffled = [...nation.landmarks].sort(() => Math.random() - 0.5);
    for (let i = 0; i < islands.length; i++) {
        let lm = shuffled[i % shuffled.length];
        islands[i].landmark = lm;
        islands[i].flag = nation.flag;
    }

    renderIslands();
}
// We'll call generateIslands() later


function lerpAngle(a, b, t) {
    if (a === undefined || isNaN(a)) a = 0;
    if (b === undefined || isNaN(b)) b = 0;
    if (t === undefined || isNaN(t) || t <= 0) t = 0.15;
    let delta = ((b - a + 360 + 180) % 360) - 180;
    return a + delta * t;
}


class Weapon {
    constructor(type, range, cooldown, speed, damage, splashRadius, colorBase, colorCore, size, particleCount, isGravity, isTorpedo) {
        this.type = type;
        this.range = range;
        this.cooldown = cooldown;
        this.speed = speed;
        this.damage = damage;
        this.splashRadius = splashRadius;
        this.colorBase = colorBase;
        this.colorCore = colorCore;
        this.size = size;
        this.particleCount = particleCount;
        this.isGravity = isGravity;
        this.isTorpedo = isTorpedo;
    }
}

const WEAPONS = {
    'missile': new Weapon('missile', 1800, 30, 9, 25, 45, '#009977', '#00ffcc', 8, 8, true, false),
    'torpedo': new Weapon('torpedo', 1400, 45, 5.6, 30, 25, '#222', '#555', 8, 10, false, true),
    'heavy':   new Weapon('heavy',   2000, 75, 6, 50, 110, '#441166', '#aa22ff', 16, 20, true, false),
    'rapid':   new Weapon('rapid',   1200, 10, 14, 10, 20, '#1155ff', '#66ccff', 6, 4, true, false)
};

// ====================================================
// 배 클래스 (Ship Class)
// 선수 유형별 스탯을 추상화
// ====================================================
class Ship {
    /**
     * @param {string} name        배 이름
     * @param {number} speed       최대 이동 속도 (px/frame)
     * @param {number} turnRate    선회력: lerpAngle 따 (0~1, 클수록 빠름)
     * @param {number} acceleration 가속도: 속도 수렴 반응성 (0~1)
     * @param {number} maxHp       최대 체력
     * @param {number} armor       장갑: 데미지 감소율 (0.0 ~ 0.8)
     * @param {number} sightRange  시야: 조준선 최대 길이 (px)
     * @param {number} cooldownMult 무기 쿨타임 배율 (1.0=기본, 0.7=30%빠름)
     * @param {number} size        선체 히트박스 크기
     * @param {string} hullColor   선체 색상
     * @param {string} sailColor   돛 색상
     */
    constructor(name, speed, turnRate, acceleration, maxHp, armor, sightRange, cooldownMult, size, hullColor, sailColor) {
        this.name         = name;
        this.speed        = speed;
        this.turnRate     = turnRate;      // 선회력
        this.acceleration = acceleration;  // 가속도
        this.maxHp        = maxHp;
        this.armor        = armor;         // 장갑 (0~0.8)
        this.sightRange   = sightRange;    // 시야 반경
        this.cooldownMult = cooldownMult;  // 무기 쿨타임 보정
        this.size         = size;          // 히트박스 크기
        this.hullColor    = hullColor;
        this.sailColor    = sailColor;
    }
}

// ====================================================
// 선수 프리셋
// 이름     | 속도 | 선회력 | 가속도 | HP  | 장갑 | 시야 | CD  | 크기 | 선체색  | 돛색
// ====================================================
const SHIP_TYPES = {
    // 프리깃 (Frigate): 기동성 중심 초계함. 빠른 속도, 낮은 체력
    'frigate':    new Ship('Frigate',    1.80, 0.18, 0.20,  80, 0.05, 200, 0.80, 18, '#8B7355', '#e2e8f0'),
    // 구축함 (Destroyer): 스탠더드 주력함. 밸런스 속도, 평균 체력
    'destroyer':  new Ship('Destroyer',  1.45, 0.13, 0.15, 120, 0.15, 180, 1.00, 24, '#5c4028', '#d0d7de'),
    // 순양함 (Cruiser): 묵직한 함선. 높은 HP, 원거리 포격
    'cruiser':    new Ship('Cruiser',    1.15, 0.09, 0.12, 180, 0.25, 220, 1.20, 30, '#4a321a', '#a8b3c1'),
    // 전함 (Battleship): 느리지만 파괴적인 요새 함선. 최고 HP, 강한 장갑
    'battleship': new Ship('Battleship', 0.85, 0.05, 0.08, 280, 0.35, 250, 1.50, 38, '#2d1e0f', '#8995a5'),
    // 코르세어 (Corsair): 해적선. 빠른 선회력, 돌격 기동
    'corsair':    new Ship('Corsair',    1.60, 0.20, 0.18, 100, 0.10, 160, 0.90, 22, '#3a1f10', '#b02020'),
};

function updateSidePanel() {
    const t = playerShipType;
    if (!t) return;

    const elTurn  = document.getElementById('stat-turn');
    const elSpeed = document.getElementById('stat-speed');
    const elHp    = document.getElementById('stat-hp');
    const elArmor = document.getElementById('stat-armor');
    const elSight = document.getElementById('stat-sight');
    const elAccel = document.getElementById('stat-accel');
    const elAtk   = document.getElementById('stat-atk');

    const valTurn  = document.getElementById('val-turn');
    const valSpeed = document.getElementById('val-speed');
    const valHp    = document.getElementById('val-hp');
    const valArmor = document.getElementById('val-armor');
    const valSight = document.getElementById('val-sight');
    const valAccel = document.getElementById('val-accel');
    const valAtk   = document.getElementById('val-atk');
    const valPwr   = document.getElementById('val-power');

    if (elTurn)  elTurn.style.width  = `${Math.min(100, Math.round((t.turnRate / 0.22) * 100))}%`;
    if (elSpeed) elSpeed.style.width = `${Math.min(100, Math.round((t.speed / 2.5) * 100))}%`;
    if (elHp)    elHp.style.width    = `${Math.max(0, Math.min(100, Math.round((player.hp / player.maxHp) * 100)))}%`;
    if (elArmor) elArmor.style.width = `${Math.min(100, Math.round((t.armor / 0.8) * 100))}%`;
    if (elSight) elSight.style.width = `${Math.min(100, Math.round((t.sightRange / 300) * 100))}%`;
    if (elAccel) elAccel.style.width = `${Math.min(100, Math.round((t.acceleration / 0.25) * 100))}%`;
    if (elAtk && WEAPONS[currentWeapon]) elAtk.style.width = `${Math.min(100, Math.round((WEAPONS[currentWeapon].damage / 50) * 100))}%`;

    const curHp = Math.max(0, Math.ceil(player.hp));
    if (valTurn)  valTurn.textContent  = `${t.turnRate.toFixed(2)}`;
    if (valSpeed) valSpeed.textContent = `${t.speed.toFixed(2)}`;
    if (valHp)    valHp.textContent    = `${curHp}/${player.maxHp}`;
    if (valArmor) valArmor.textContent = `${Math.round(t.armor * 100)}%`;
    if (valSight) valSight.textContent = `${t.sightRange}`;
    if (valAccel) valAccel.textContent = `${t.acceleration.toFixed(2)}`;
    if (valAtk && WEAPONS[currentWeapon]) valAtk.textContent = `${WEAPONS[currentWeapon].damage}`;

    if (valPwr) {
        if (player.isCharging) {
            valPwr.textContent = `${Math.round(player.power)}%`;
        } else {
            let cdPct = Math.max(0, Math.round(100 - (player.cooldown / player.maxCooldown) * 100));
            valPwr.textContent = cdPct === 100 ? 'READY' : `${cdPct}%`;
        }
    }

    const elHpTxt = document.getElementById('hp-readout');
    if (elHpTxt) elHpTxt.innerText = `HP: ${curHp} / ${player.maxHp}`;
}

// 현재 플레이어 함선 타입 (추후 선장 선택 메뉴에서 바꾼 수 있음)
let playerShipType = SHIP_TYPES['destroyer'];
// 이제 playerShipType 가 입으니 HP 안전하게 초기화
player.hp = playerShipType.maxHp;

const projectiles = [];
const explosions = [];
let enemies = [];

function fireEnemyProjectile(enemy) {
    const dx = (player.x + player.size/2) - (enemy.x + enemy.size/2);
    const dy = (player.y + player.size/2) - (enemy.y + enemy.size/2);
    const dist = Math.hypot(dx, dy);
    
    let targetX = player.x;
    let targetY = player.y;
    if (currentStage > 2) {
        let leadTime = dist / 6;
        if (keys.w) targetY -= player.speed * leadTime;
        if (keys.s) targetY += player.speed * leadTime;
        if (keys.a) targetX -= player.speed * leadTime;
        if (keys.d) targetX += player.speed * leadTime;
    }
    
    const dx2 = targetX - enemy.x;
    const dy2 = targetY - enemy.y;
    const fireAngle = Math.atan2(dy2, dx2) * 180 / Math.PI;
    
    let weaponKey = 'missile';
    if (currentStage >= 2 && Math.random() > 0.6) weaponKey = 'torpedo';
    if (currentStage >= 4 && Math.random() > 0.8) weaponKey = 'heavy';

    const w = WEAPONS[weaponKey];
    const angleRad = fireAngle * Math.PI / 180;
    const ex = enemy.x + enemy.size/2;
    const ey = enemy.y + enemy.size/2;
    const eSpeed = w.speed * 0.65;
    
    const flightFrames = dist / eSpeed;
    const gravity = w.isGravity ? 0.15 : 0;
    const vz = w.isGravity ? (gravity * flightFrames) / 2 : 0;
    
    


    projectiles.push({
        weapon: w,
        isEnemy: true,
        x: ex, y: ey,
        startX: ex, startY: ey,
        z: 0,
        vx: Math.cos(angleRad) * eSpeed,
        vy: Math.sin(angleRad) * eSpeed,
        vz: vz,
        gravity: gravity,
        customRange: dist
    });
}


// 이벤트 리스너
window.addEventListener('keydown', (e) => {
    if (e.repeat) return; // 키 누르고 있을 때의 자동 반복 로그 스팸 방지
    
    if (e.code === 'KeyW' || e.key === 'w' || e.key === 'W' || e.key === 'ㅈ') {
        if (!keys.w) { keys.w = true; if (isDebugMode) addMoveVerification('W', 0, -1); }
    }
    if (e.code === 'KeyA' || e.key === 'a' || e.key === 'A' || e.key === 'ㅁ') {
        if (!keys.a) { keys.a = true; if (isDebugMode) addMoveVerification('A', -1, 0); }
    }
    if (e.code === 'KeyS' || e.key === 's' || e.key === 'S' || e.key === 'ㄴ') {
        if (!keys.s) { keys.s = true; if (isDebugMode) addMoveVerification('S', 0, 1); }
    }
    if (e.code === 'KeyD' || e.key === 'd' || e.key === 'D' || e.key === 'ㅇ') {
        if (!keys.d) { keys.d = true; if (isDebugMode) addMoveVerification('D', 1, 0); }
    }
    if (e.code === 'ArrowUp') { keys.ArrowUp = true; if (isDebugMode) addMoveVerification('ArrowUp', 0, -1); }
    if (e.code === 'ArrowDown') { keys.ArrowDown = true; if (isDebugMode) addMoveVerification('ArrowDown', 0, 1); }
    if (e.code === 'ArrowLeft') { keys.ArrowLeft = true; if (isDebugMode) addMoveVerification('ArrowLeft', -1, 0); }
    if (e.code === 'ArrowRight') { keys.ArrowRight = true; if (isDebugMode) addMoveVerification('ArrowRight', 1, 0); }

    if (e.key === '1') selectWeapon('missile');
    if (e.key === '2') selectWeapon('torpedo');
    if (e.key === '3') selectWeapon('heavy');
    if (e.key === '4') selectWeapon('rapid');

    if (e.key === 'Enter') {
        if (isStageCleared) {
            isStageCleared = false;
            updateStage(currentStage + 1);
            player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.3);
            updateSidePanel();
        }
    }

    if (e.code === 'Space') {
        e.preventDefault();
        if (!player.isCharging) {
            player.isCharging = true;
            player.chargeDist = 0;
        }
    }
});

window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyW' || e.key === 'w' || e.key === 'W' || e.key === 'ㅈ') keys.w = false;
    if (e.code === 'KeyA' || e.key === 'a' || e.key === 'A' || e.key === 'ㅁ') keys.a = false;
    if (e.code === 'KeyS' || e.key === 's' || e.key === 'S' || e.key === 'ㄴ') keys.s = false;
    if (e.code === 'KeyD' || e.key === 'd' || e.key === 'D' || e.key === 'ㅇ') keys.d = false;
    if (e.code === 'ArrowUp') keys.ArrowUp = false;
    if (e.code === 'ArrowDown') keys.ArrowDown = false;
    if (e.code === 'ArrowLeft') keys.ArrowLeft = false;
    if (e.code === 'ArrowRight') keys.ArrowRight = false;

    if (e.code === 'Space') {
        if (player.isCharging) {
            player.isCharging = false;
            if (player.cooldown <= 0) {
                const w = WEAPONS[currentWeapon];
                fireProjectile(player.x + player.size/2, player.y + player.size/2, player.angle, player.chargeDist || 300);
                player.cooldown = w.cooldown;
                player.maxCooldown = w.cooldown;
            }
            player.power = 0;
            player.chargeDist = 0;
        }
    }
});

canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    // 스크린 좌표로 저장 (각도 계산은 update()에서 TILT 보정)
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
});

canvas.addEventListener('mousedown', (e) => {
    window.focus();
    if (isStageCleared) {
        isStageCleared = false;
        updateStage(currentStage + 1);
        player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.3);
        updateSidePanel();
        return;
    }

    mouse.down = true;
    player.isCharging = true;
    player.chargeDist = 0;
    
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    
    let worldMouseX = mouse.x + camera.x;
    let worldMouseY = (mouse.y / TILT) + camera.y;
    let shipCenterX = player.x + player.size/2;
    let shipCenterY = player.y + player.size/2;
    let dx = worldMouseX - shipCenterX;
    let dy = worldMouseY - shipCenterY;
    let dist = Math.hypot(dx, dy);
    
    const w = WEAPONS[currentWeapon] || WEAPONS['missile'];
    let clampedDist = Math.min(w.range, Math.max(40, dist));
    
    player.targetPoint = {
        worldX: worldMouseX,
        worldY: worldMouseY,
        dist: dist,
        clampedDist: clampedDist,
        hasTarget: true
    };
    
    player.targetAngle = Math.atan2(dy, dx) * 180 / Math.PI;

    if (isDebugMode) addDebugLog('AIM', `CLICK TARGET (${Math.round(worldMouseX)}, ${Math.round(worldMouseY)})`, `Target reticle created at (${Math.round(worldMouseX)}, ${Math.round(worldMouseY)})`, 'VERIFIED');
});

window.addEventListener('mouseup', (e) => {
    mouse.down = false;
    if (player.isCharging) {
        player.isCharging = false;
        if (player.cooldown <= 0) {
            const w = WEAPONS[currentWeapon] || WEAPONS['missile'];
            fireProjectile(player.x + player.size/2, player.y + player.size/2, player.angle, player.chargeDist || player.targetPoint.clampedDist);
            player.cooldown = w.cooldown;
            player.maxCooldown = w.cooldown;
        }
        player.power = 0;
        player.chargeDist = 0;
    }
});

window.addEventListener('mouseleave', () => {
    mouse.down = false;
    player.isCharging = false;
});

// AABB 충돌 체크 (사각형)
function checkCollisionSquare(x1, y1, w1, h1, x2, y2, w2, h2) {
    return x1 < x2 + w2 &&
           x1 + w1 > x2 &&
           y1 < y2 + h2 &&
           y1 + h1 > y2;
}

function fireProjectile(startX, startY, angle, firedDist = 500) {
    const w = WEAPONS[currentWeapon] || WEAPONS['missile'];
    let safeAngle = (angle === undefined || isNaN(angle)) ? 0 : angle;
    const angleRad = safeAngle * Math.PI / 180;
    
    const actualDist = Math.max(40, Math.min(w.range, (firedDist || 300)));
    const pSpeed = w.speed;
    
    // 도달 시간(프레임) 계산
    const flightFrames = actualDist / pSpeed;
    const gravity = w.isGravity ? 0.15 : 0;
    const vz = w.isGravity ? (gravity * flightFrames) / 2 : 0;
    
    
    if (isDebugMode) {
        const targetX = player.targetPoint.worldX;
        const targetY = player.targetPoint.worldY;
        const landingX = startX + Math.cos(angleRad) * actualDist;
        const landingY = startY + Math.sin(angleRad) * actualDist;
        const errorDist = Math.hypot(landingX - targetX, landingY - targetY);
        
        let ratio = actualDist / (player.targetPoint.clampedDist || 400);
        let status = 'VERIFIED ✅';
        if (ratio > 1.1) status = 'VERIFIED ⚠️ [OVERSHOOT]';
        else if (ratio < 0.9) status = 'VERIFIED 🟡 [UNDER-RANGE]';

        let subText = `Trajectory Aimed at (${Math.round(targetX)}, ${Math.round(targetY)}) ➔ Calculated Landing: (${Math.round(landingX)}, ${Math.round(landingY)}) [Error: ${errorDist.toFixed(1)}px]`;
        addDebugLog('FIRE', `LAUNCH [${w.type.toUpperCase()}] (Range: ${actualDist.toFixed(0)}px)`, subText, status);
    }

    projectiles.push({
        weapon: w,
        isEnemy: false,
        x: startX,
        y: startY,
        startX: startX,
        startY: startY,
        z: 0,
        vx: Math.cos(angleRad) * pSpeed,
        vy: Math.sin(angleRad) * pSpeed,
        vz: vz,
        gravity: gravity,
        customRange: actualDist
    });
}

function update() {
    // 1. 실시간 포탑 조준 각도 갱신 (마우스 커서 또는 배 이동 시 마우스 월드 위치를 연속 조준)
    let worldMouseX = mouse.x + camera.x;
    let worldMouseY = (mouse.y / TILT) + camera.y;
    let aimDx = worldMouseX - (player.x + player.size/2);
    let aimDy = worldMouseY - (player.y + player.size/2);
    if (!isNaN(aimDx) && !isNaN(aimDy) && (aimDx !== 0 || aimDy !== 0)) {
        player.targetAngle = Math.atan2(aimDy, aimDx) * 180 / Math.PI;
    }
    
    // 부드러운 포신 회전 - 선회력(turnRate) 적용
    player.angle = lerpAngle(player.angle, player.targetAngle, player.turnRate);
    let displayAngle = ((player.angle % 360) + 540) % 360 - 180;
    uiAngle.innerText = `ANG: ${Math.round(displayAngle)}°`;

    // 2. 쿨타임 및 스페이스바/마우스 차징 사거리 갱신 (오버슛 지원)
    if (player.cooldown > 0) {
        player.cooldown--;
    }
    
    if (player.isCharging) {
        const w = WEAPONS[currentWeapon];
        let targetLimit = player.targetPoint.clampedDist || 400;
        
        // 차징 진행: 지속적으로 사거리가 늘어나며 최대 무기 범위(w.range)까지 오버슛!
        let advanceStep = Math.max(12, targetLimit / 30);
        player.chargeDist = (player.chargeDist || 0) + advanceStep;

        // 최대 무기 사정거리 제한
        if (player.chargeDist > w.range) {
            player.chargeDist = w.range;
        }
        
        let ratio = player.chargeDist / targetLimit;
        
        // 존(Zone) 판정: 짧음(Amber) -> 락온(Cyan/Green) -> 오버슛(Red)
        if (ratio < 0.9) {
            uiPower.style.background = '#ffcc00'; // 노란색
            player.power = Math.round(ratio * 100);
        } else if (ratio <= 1.1) {
            uiPower.style.background = '#00ffcc'; // 락온 청록색
            player.power = 100;
        } else {
            uiPower.style.background = '#ff3344'; // 오버슛 빨간색
            player.power = Math.min(150, Math.round(ratio * 100));
        }
    } else {
        let cdPercent = Math.max(0, 100 - (player.cooldown / player.maxCooldown) * 100);
        uiPower.style.background = '#4a90e2';
        uiPower.style.width = `${cdPercent}%`;
    }

    updateSidePanel();

    verifyPendingActions();

    if (isDebugMode) {
        const posEl = document.getElementById('debug-player-pos');
        const angEl = document.getElementById('debug-player-angle');
        const tgtEl = document.getElementById('debug-target-info');
        if (posEl) posEl.innerText = `PLAYER: (${Math.round(player.x)}, ${Math.round(player.y)}) | VEL: (${player.vx.toFixed(2)}, ${player.vy.toFixed(2)}) | SPEED: ${player.speed}`;
        if (angEl) angEl.innerText = `HULL: ${player.hullAngle.toFixed(1)}° | TURRET: ${player.angle.toFixed(1)}° | WEAPON: ${currentWeapon.toUpperCase()}`;
        if (tgtEl) tgtEl.innerText = `TARGET: (${Math.round(player.targetPoint.worldX)}, ${Math.round(player.targetPoint.worldY)}) | CHARGE: ${Math.round(player.chargeDist || 0)}px | STATUS: ${player.isCharging ? 'CHARGING' : 'READY'}`;
    }


    // 3. 가속도 기반 이동 (Ship.acceleration 적용)
    let targetVx = 0, targetVy = 0;
    let moveDx = 0, moveDy = 0;
    if (keys.w || keys.ArrowUp) { targetVy = -player.speed; moveDy = -1; }
    if (keys.s || keys.ArrowDown) { targetVy =  player.speed; moveDy =  1; }
    if (keys.a || keys.ArrowLeft) { targetVx = -player.speed; moveDx = -1; }
    if (keys.d || keys.ArrowRight) { targetVx =  player.speed; moveDx =  1; }
    // 대각선 이동 속도 정규화
    if (moveDx !== 0 && moveDy !== 0) { targetVx *= 0.707; targetVy *= 0.707; }
    
    // 속도 벡터를 acceleration으로 Lerp (= 스르륵 'inertia')
    let currentAccel = player.acceleration;
    if (mouse.down || player.isCharging || keys.Space) {
        currentAccel *= 0.8;
    }
    player.vx += (targetVx - player.vx) * currentAccel;
    player.vy += (targetVy - player.vy) * currentAccel;
    
    let newX = player.x + player.vx;
    let newY = player.y + player.vy;
    
    // 선체 방향 유지 및 갱신 (키 입력 직관적 반영 + 정지 시 이전 방향 보존)
    if (player.targetHullAngle === undefined || isNaN(player.targetHullAngle)) {
        player.targetHullAngle = player.hullAngle || 0;
    }
    if (moveDx !== 0 || moveDy !== 0) {
        player.targetHullAngle = Math.atan2(moveDy, moveDx) * 180 / Math.PI;
    }
    // 선체 회전 반응성 향상 (turnRate * 1.8)
    const turnSpeed = Math.max(0.2, (player.turnRate || 0.13) * 1.8);
    player.hullAngle = lerpAngle(player.hullAngle, player.targetHullAngle, turnSpeed);

    // 월드 경계
    if (newX < 0) { newX = 0; player.vx = 0; }
    if (newX + player.size > WORLD_WIDTH) { newX = WORLD_WIDTH - player.size; player.vx = 0; }
    if (newY < 0) { newY = 0; player.vy = 0; }
    if (newY + player.size > WORLD_HEIGHT) { newY = WORLD_HEIGHT - player.size; player.vy = 0; }

    // 섬 충돌
    let canMove = true;
    for (let island of islands) {
        if (checkCollisionSquare(newX, newY, player.size, player.size, island.x, island.y, island.w, island.h)) {
            canMove = false;
            player.vx *= -0.3; player.vy *= -0.3; // 충돌 시 반발
            break;
        }
    }
    if (canMove) {
        player.x = newX;
        player.y = newY;
    }


    // 3.8 적 AI 로직
    // 카메라 위치 갱신
    camera.x = player.x + player.size/2 - canvas.width/2;
    camera.y = player.y + player.size/2 - canvas.height/2;
    if (camera.x < 0) camera.x = 0;
    if (camera.y < 0) camera.y = 0;
    if (camera.x > WORLD_WIDTH - canvas.width) camera.x = WORLD_WIDTH - canvas.width;
    if (camera.y > WORLD_HEIGHT - canvas.height) camera.y = WORLD_HEIGHT - canvas.height;

    // 3.8 적 AI 및 함선 간 겹침 방지 (Separation & Flocking System)
    for (let enemy of enemies) {
        // 플레이어와의 거리 & 각도
        const dx = (player.x + player.size/2) - (enemy.x + enemy.size/2);
        const dy = (player.y + player.size/2) - (enemy.y + enemy.size/2);
        const dist = Math.sqrt(dx*dx + dy*dy);
        const angleToPlayer = Math.atan2(dy, dx) * 180 / Math.PI;

        enemy.targetAngle = angleToPlayer; // 포신은 플레이어 조준
        enemy.angle = lerpAngle(enemy.angle, enemy.targetAngle, enemy.turnRate || 0.1);

        // --- 다른 적들과의 반발력 (Separation Force) ---
        let sepX = 0, sepY = 0;
        for (let other of enemies) {
            if (other === enemy) continue;
            let edx = (enemy.x + enemy.size/2) - (other.x + other.size/2);
            let edy = (enemy.y + enemy.size/2) - (other.y + other.size/2);
            let edist = Math.hypot(edx, edy);
            let minDist = (enemy.size + other.size) * 1.3;
            if (edist < minDist && edist > 0.001) {
                let push = (minDist - edist) / minDist;
                sepX += (edx / edist) * push * 1.5;
                sepY += (edy / edist) * push * 1.5;
            }
        }

        // 함선 종류별 선호 전투 거리 (preferredDist)
        let prefDist = enemy.preferredDist || 220;
        let moveSpeed = 0;
        if (dist > prefDist + 40) moveSpeed = enemy.speed;
        else if (dist < prefDist - 40) moveSpeed = -enemy.speed * 0.6;
        else moveSpeed = enemy.speed * 0.2; // 포격 거리 내에서는 미세 유지

        // 목표 방향에 분산 벡터 융합
        let targetDirX = Math.cos(angleToPlayer * Math.PI / 180) * moveSpeed + sepX;
        let targetDirY = Math.sin(angleToPlayer * Math.PI / 180) * moveSpeed + sepY;

        let moveDir = Math.atan2(targetDirY, targetDirX) * 180 / Math.PI;
        let moveMag = Math.hypot(targetDirX, targetDirY);
        if (moveMag > enemy.speed) moveMag = enemy.speed;

        if (moveMag > 0.05) {
            enemy.targetHullAngle = moveDir;
            enemy.hullAngle = lerpAngle(enemy.hullAngle, enemy.targetHullAngle, (enemy.turnRate || 0.1) * 0.7);

            let nX = enemy.x + Math.cos(moveDir * Math.PI / 180) * moveMag;
            let nY = enemy.y + Math.sin(moveDir * Math.PI / 180) * moveMag;

            // 섬 충돌 체크
            let canE = true;
            for (let island of islands) {
                if (checkCollisionSquare(nX, nY, enemy.size, enemy.size, island.x, island.y, island.w, island.h)) {
                    canE = false;
                    break;
                }
            }
            if (canE && nX > 0 && nX < WORLD_WIDTH - enemy.size && nY > 0 && nY < WORLD_HEIGHT - enemy.size) {
                enemy.vx = nX - enemy.x;
                enemy.vy = nY - enemy.y;
                enemy.x = nX;
                enemy.y = nY;
                spawnShipWake(enemy);
            } else {
                enemy.vx = 0; enemy.vy = 0;
            }
        } else {
            enemy.vx = 0; enemy.vy = 0;
            enemy.hullAngle = lerpAngle(enemy.hullAngle, enemy.targetAngle, (enemy.turnRate || 0.1) * 0.5);
        }

        // 사격 (사정거리 내에서)
        if (dist < (enemy.sightRange || 350)) {
            enemy.cooldown--;
            if (enemy.cooldown <= 0) {
                fireEnemyProjectile(enemy);
                enemy.cooldown = enemy.maxCooldown;
            }
        }
    }

    // === 하드 물리적 함선 간 겹침 방지 밀어내기 (Ship-Ship Hard Separation) ===
    for (let i = 0; i < enemies.length; i++) {
        for (let j = i + 1; j < enemies.length; j++) {
            let e1 = enemies[i];
            let e2 = enemies[j];
            let dx = (e2.x + e2.size/2) - (e1.x + e1.size/2);
            let dy = (e2.y + e2.size/2) - (e1.y + e1.size/2);
            let dist = Math.hypot(dx, dy);
            let minDist = (e1.size + e2.size) * 0.85;
            if (dist < minDist && dist > 0.001) {
                let overlap = (minDist - dist) / 2;
                let nx = dx / dist;
                let ny = dy / dist;
                e1.x -= nx * overlap;
                e1.y -= ny * overlap;
                e2.x += nx * overlap;
                e2.y += ny * overlap;
            }
        }
    }

    // 플레이어와의 물리적 밀어내기 (Player-Enemy Collision Push)
    for (let enemy of enemies) {
        let dx = (enemy.x + enemy.size/2) - (player.x + player.size/2);
        let dy = (enemy.y + enemy.size/2) - (player.y + player.size/2);
        let dist = Math.hypot(dx, dy);
        let minDist = (enemy.size + player.size) * 0.85;
        if (dist < minDist && dist > 0.001) {
            let overlap = minDist - dist;
            let nx = dx / dist;
            let ny = dy / dist;
            enemy.x += nx * overlap * 0.6;
            enemy.y += ny * overlap * 0.6;
            player.vx -= nx * overlap * 0.4;
            player.vy -= ny * overlap * 0.4;
        }
    }
    
    // 스테이지 클리어 처리
    if (enemies.length === 0 && currentStage > 0 && !isStageCleared) {
        isStageCleared = true;
    }

    // 3.5 배 이동 시 V자 선수파 & 선미 거품 항적(Wake) 파티클 생성
    spawnShipWake(player);

    // 4. 발사체
    for (let i = projectiles.length - 1; i >= 0; i--) {
        let p = projectiles[i];
        let w = p.weapon;
        
        p.x += p.vx;
        p.y += p.vy;
        
        // 궤적 파티클 생성
        if (Math.random() > 0.5) {
            if (w.isTorpedo) {
                explosions.push({
                    x: p.x, y: p.y,
                    vx: (Math.random()-0.5)*0.5, vy: (Math.random()-0.5)*0.5,
                    life: 0.4, size: 3, color: 'rgba(255, 255, 255, 0.4)'
                });
            } else {
                explosions.push({
                    x: p.x, y: p.y - (p.z || 0),
                    vx: 0, vy: 0,
                    life: 0.5, size: w.size * 0.8, color: 'rgba(200, 200, 200, 0.5)'
                });
            }
        }
        
        let explode = false;
        let dist = Math.hypot(p.x - p.startX, p.y - p.startY);
        
        if (w.isGravity) {
            p.z += p.vz;
            p.vz -= p.gravity;
            if (p.z <= 0) {
                p.z = 0;
                explode = true;
            }
        } else if (w.isTorpedo) {
            let actualRange = p.customRange || w.range;
            // 어뢰: 섬 충돌 및 범위 초과 시 폭발
            if (dist >= actualRange || p.x < 0 || p.x > WORLD_WIDTH || p.y < 0 || p.y > WORLD_HEIGHT) {
                explode = true;
            } else {
                for (let island of islands) {
                    if (checkCollisionSquare(p.x, p.y, w.size, w.size, island.x, island.y, island.w, island.h)) {
                        explode = true;
                        break;
                    }
                }
            }
            
            // 어뢰: 이동 중 다이렉트 충돌 체크
            if (!explode) {
                if (p.isEnemy) {
                    if (checkCollisionSquare(p.x, p.y, w.size, w.size, player.x, player.y, player.size, player.size)) explode = true;
                } else {
                    for (let enemy of enemies) {
                        if (checkCollisionSquare(p.x, p.y, w.size, w.size, enemy.x, enemy.y, enemy.size, enemy.size)) {
                            explode = true;
                            break;
                        }
                    }
                }
            }
        }
        
        // 사거리 도달
        let currentRange = p.customRange || w.range;
        if (dist >= currentRange) {
            explode = true;
        }

        if (explode) {
            // 스플래시 데미지 처리
            let hits = [];
            
            if (p.isEnemy) {
                let pd = Math.hypot(player.x + player.size/2 - p.x, player.y + player.size/2 - p.y);
                if (pd <= w.splashRadius) hits.push('player');
            } else {
                for (let e=0; e<enemies.length; e++) {
                    let enemy = enemies[e];
                    let ed = Math.hypot(enemy.x + enemy.size/2 - p.x, enemy.y + enemy.size/2 - p.y);
                    if (ed <= w.splashRadius) {
                        hits.push(e);
                    }
                }
            }
            
            for (let hitTarget of hits) {
                if (hitTarget === 'player') {
                    // 장갑(armor)으로 데미지 감소
                    let actualDmg = Math.round(w.damage * (1 - player.armor));
                    player.hp -= actualDmg;
                    if (player.hp < 0) player.hp = 0;
                    uiHp.style.width = `${(player.hp / player.maxHp)*100}%`;
                } else {
                    let enemy = enemies[hitTarget];
                    let actualDmg = Math.round(w.damage * (1 - (enemy.armor || 0)));
                    let ed = Math.hypot(enemy.x + enemy.size/2 - p.x, enemy.y + enemy.size/2 - p.y);
                    
                    if (w.type === 'missile' && ed <= Math.max(enemy.size, 20) / 2) {
                        if (Math.random() < 0.05) {
                            actualDmg = Math.round(actualDmg * 2);
                            explosions.push({
                                type: 'text', text: 'CRITICAL!',
                                x: enemy.x + enemy.size/2, y: enemy.y,
                                life: 1.0, color: '#ffcc00'
                            });
                        }
                    }
                    enemy.hp -= actualDmg;
                }
            }
            
            // 적 격침 체크 (역순) + 코인 획득
            for (let e = enemies.length - 1; e >= 0; e--) {
                if (enemies[e].hp <= 0) {
                    // 함선 타입별 코인 차등: 프리걯 30, 구측함 50, 순양함 80, 전함 150, 코서 40
                    const coinTable = { frigate: 30, destroyer: 50, cruiser: 80, battleship: 150, corsair: 40 };
                    const reward = coinTable[enemies[e].shipTypeName] || 50;
                    player.coins += reward;
                    const uiCoins = document.getElementById('coin-display');
                    if (uiCoins) uiCoins.innerText = '💰 ' + player.coins;
                    enemies.splice(e, 1);
                }
            }

            // 폭발 이펙트 생성
            for(let j=0; j<w.particleCount; j++) {
                explosions.push({
                    x: p.x,
                    y: p.y,
                    z: p.z || 0,
                    vx: (Math.random() - 0.5) * (w.splashRadius * 0.2),
                    vy: (Math.random() - 0.5) * (w.splashRadius * 0.2),
                    vz: Math.random() * (w.isTorpedo ? 2 : 5),
                    life: 1.0,
                    size: (w.size/2) + Math.random() * w.size,
                    color: (Math.random() > 0.5) ? w.colorCore : w.colorBase
                });
            }
            
            // 스플래시 범위 이펙트 (링)
            explosions.push({
                x: p.x, y: p.y, z: p.z || 0,
                vx: 0, vy: 0, vz: 0,
                life: 1.0,
                size: w.splashRadius, // 그릴 때 점점 커지면서 사라지게 하면 예쁨 (추가 커스텀용)
                color: 'ring',
                baseColor: w.colorCore
            });
            
            projectiles.splice(i, 1);
        }
    }

    // 5. 폭발 (파티클 물리엔진 - Z축 중력 적용)
    for (let i = explosions.length - 1; i >= 0; i--) {
        let exp = explosions[i];
        exp.x += exp.vx;
        exp.y += exp.vy;
        exp.z = (exp.z || 0) + (exp.vz || 0);
        if (exp.vz !== undefined) {
            exp.vz -= 0.3; // 중력
            if (exp.z < 0) {
                exp.z = 0;
                exp.vz *= -0.5; // 바운스
            }
        }
        let decay = exp.lifeDecay || 0.05;
        exp.life -= decay;
        if (exp.life <= 0) {
            explosions.splice(i, 1);
        }
    }
}

// === 배 수면 물살 & 항적 생성 함수 (길게 늘어나는 V자 물살 파문) ===
function spawnShipWake(ship) {
    const vx = ship.vx || 0;
    const vy = ship.vy || 0;
    const speed = Math.hypot(vx, vy);
    if (speed < 0.12) return;

    const centerX = ship.x + ship.size / 2;
    const centerY = ship.y + ship.size / 2;
    const rad = (ship.hullAngle || 0) * Math.PI / 180;

    // 1. 선미 V자 물살 파문 & 거품 (Stern Foam Trail)
    if (Math.random() > 0.35) {
        const sternDist = ship.size * 0.45;
        const sternX = centerX - Math.cos(rad) * sternDist;
        const sternY = centerY - Math.sin(rad) * sternDist;

        [-0.4, 0.4].forEach(sideAngle => {
            const sideRad = rad + Math.PI + sideAngle;
            explosions.push({
                type: 'foam_wake',
                x: sternX,
                y: sternY,
                z: 0,
                vx: Math.cos(sideRad) * (speed * 0.35 + 0.15),
                vy: Math.sin(sideRad) * (speed * 0.35 + 0.15),
                angle: rad,
                life: 1.0,
                lifeDecay: 0.015, // 길게 수면에 남아 V자 항적 형성
                size: ship.size * 0.15,
                maxSize: ship.size * 0.55
            });
        });
    }

    // 2. 선수 V자 물보라 선 (Bow Wave Splashes)
    if (Math.random() > 0.5) {
        const bowDist = ship.size * 0.45;
        const bowX = centerX + Math.cos(rad) * bowDist;
        const bowY = centerY + Math.sin(rad) * bowDist;

        [-0.75, 0.75].forEach(sideAngle => {
            const waveRad = rad + sideAngle;
            explosions.push({
                type: 'bow_wave',
                x: bowX,
                y: bowY,
                z: 0,
                vx: Math.cos(waveRad) * (speed * 0.3 + 0.1),
                vy: Math.sin(waveRad) * (speed * 0.3 + 0.1),
                angle: waveRad,
                life: 1.0,
                lifeDecay: 0.02, // 길게 퍼짐
                size: ship.size * 0.15,
                maxSize: ship.size * 0.5
            });
        });
    }
}

// 하이엔드 HD 렌더링 시스템 (벡터 기반)
const PALETTE = {
    waterBase: '#0090c0',
    waterLight: '#16b5d4',
    waterDark: '#0075a3',
    beach: '#d7ccaa',
    grass: '#429e2f',
    cliffBase: '#9e9689',
    cliffShadow: '#7a7369'
};

function drawShipVector(ctx, px, py, hullAngle, turretAngle, size, isEnemy = false, customHullColor = null, customSailColor = null) {
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, TILT);
    
    // 1. 선체 (Hull) 렌더링
    ctx.save();
    ctx.rotate((hullAngle + 90) * Math.PI / 180);
    
    // 선체 그림자
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 10;
    
    // 선체 (Hull)
    ctx.fillStyle = customHullColor || (isEnemy ? '#3a2514' : '#6b4c30');
    ctx.beginPath();
    ctx.ellipse(0, 0, size/2, size, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // 그림자 리셋
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    
    // 갑판 (Deck)
    ctx.fillStyle = '#9e734b';
    ctx.beginPath();
    ctx.ellipse(0, 0, size/2.5, size/1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // 후미 조타실 (Cabin)
    ctx.fillStyle = '#543b23';
    ctx.beginPath();
    ctx.rect(-size/3, size/4, size/1.5, size/2);
    ctx.fill();
    

    
    // 선체 렌더링 끝
    ctx.restore();
    
    // 2. 포탑 및 포신 (Turret) 렌더링
    ctx.save();
    // 포탑은 선체의 앞쪽(hullAngle 방향으로 -size/2 만큼 이동한 곳)에 위치해야 합니다.
    let hullRad = (hullAngle + 90) * Math.PI / 180;
    // local 0, -size/2 in hull space translates to:
    let tx = Math.cos(hullRad - Math.PI/2) * (size/2);
    let ty = Math.sin(hullRad - Math.PI/2) * (size/2);
    
    ctx.translate(tx, ty);
    // 포탑은 turretAngle 방향을 봅니다.
    ctx.rotate((turretAngle + 90) * Math.PI / 180);
    
    ctx.fillStyle = isEnemy ? '#111' : '#333';
    ctx.beginPath();
    ctx.arc(0, 0, size/5, 0, Math.PI * 2); // 포탑 베이스
    ctx.fill();
    
    ctx.fillStyle = isEnemy ? '#000' : '#1a1a1a';
    ctx.beginPath();
    ctx.rect(-size/12, -12, size/6, 12); // 포신 (앞으로 뻗음)
    ctx.fill();
    ctx.restore();
    
    // 3. 돛 렌더링 (돛은 선체 각도를 따르거나 고정될 수 있지만, 편의상 선체 각도를 따르게 함)
    ctx.save();
    ctx.rotate((hullAngle + 90) * Math.PI / 180);
    
    // 메인 마스트
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(0, -size/6, 3, 0, Math.PI*2);
    ctx.fill();
    
    // 돛 (Sail) - 곡선 
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 15;
    
    ctx.fillStyle = customSailColor || (isEnemy ? '#b02020' : '#ffffff');
    ctx.beginPath();
    ctx.moveTo(-size*1.2, -size/6);
    ctx.quadraticCurveTo(0, -size*1.2, size*1.2, -size/6);
    ctx.quadraticCurveTo(0, -size*0.5, -size*1.2, -size/6);
    ctx.fill();
    
    ctx.restore(); // 돛 리스토어
    ctx.restore(); // 월드 트랜스폼 리스토어
}

let timeTick = 0;

function draw() {
    timeTick++;
    
    // 1. 역동적인 바다 (HD Vector Gradient)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bgGrad.addColorStop(0, PALETTE.waterDark);
    bgGrad.addColorStop(0.5, PALETTE.waterBase);
    bgGrad.addColorStop(1, PALETTE.waterLight);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // 부드러운 물결 (Vector Curves)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        let yBase = (timeTick * 0.5 + i * 120) % (canvas.height + 100) - 50;
        ctx.moveTo(-50, yBase);
        for(let x=0; x<=canvas.width + 100; x+=150) {
            ctx.quadraticCurveTo(x+75, yBase + Math.sin(timeTick*0.03 + i)*25, x+150, yBase);
        }
        ctx.stroke();
    }

    ctx.save();
    ctx.translate(-camera.x, -camera.y * TILT);

    // === 월드 경계 이동 불가 영역 음영 렌더링 ===
    // 1. 월드 외부 사방 음영 (Out of bounds dark ocean)
    ctx.fillStyle = 'rgba(3, 8, 16, 0.92)';
    ctx.fillRect(-2000, -2000, WORLD_WIDTH + 4000, 2000); // 상단
    ctx.fillRect(-2000, WORLD_HEIGHT * TILT, WORLD_WIDTH + 4000, 2000); // 하단
    ctx.fillRect(-2000, 0, 2000, WORLD_HEIGHT * TILT); // 좌측
    ctx.fillRect(WORLD_WIDTH, 0, 2000, WORLD_HEIGHT * TILT); // 우측

    // 2. 월드 가장자리 경계 경고선 (Danger border)
    ctx.strokeStyle = 'rgba(255, 50, 50, 0.6)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 12]);
    ctx.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT * TILT);
    ctx.setLineDash([]);

    // 3. 가장자리 붉은 음영 안개 (Border Red Warning Vignette)
    const bGradTop = ctx.createLinearGradient(0, 0, 0, 60 * TILT);
    bGradTop.addColorStop(0, 'rgba(180, 20, 20, 0.35)');
    bGradTop.addColorStop(1, 'transparent');
    ctx.fillStyle = bGradTop;
    ctx.fillRect(0, 0, WORLD_WIDTH, 60 * TILT);

    const bGradBottom = ctx.createLinearGradient(0, WORLD_HEIGHT * TILT - 60 * TILT, 0, WORLD_HEIGHT * TILT);
    bGradBottom.addColorStop(0, 'transparent');
    bGradBottom.addColorStop(1, 'rgba(180, 20, 20, 0.35)');
    ctx.fillStyle = bGradBottom;
    ctx.fillRect(0, WORLD_HEIGHT * TILT - 60 * TILT, WORLD_WIDTH, 60 * TILT);

    const bGradLeft = ctx.createLinearGradient(0, 0, 60, 0);
    bGradLeft.addColorStop(0, 'rgba(180, 20, 20, 0.35)');
    bGradLeft.addColorStop(1, 'transparent');
    ctx.fillStyle = bGradLeft;
    ctx.fillRect(0, 0, 60, WORLD_HEIGHT * TILT);

    const bGradRight = ctx.createLinearGradient(WORLD_WIDTH - 60, 0, WORLD_WIDTH, 0);
    bGradRight.addColorStop(0, 'transparent');
    bGradRight.addColorStop(1, 'rgba(180, 20, 20, 0.35)');
    ctx.fillStyle = bGradRight;
    ctx.fillRect(WORLD_WIDTH - 60, 0, 60, WORLD_HEIGHT * TILT);

    // 2. 고품질 섬 타일 렌더링 (오프스크린 캐시 사용)
    ctx.drawImage(islandCanvas, 0, 0);
    drawLandmarks(ctx);

    // 3. 플레이어 (HD 벡터 함선 렌더링)
    if (player.hp > 0) {
        drawShipVector(ctx, player.x + player.size / 2, (player.y + player.size / 2) * TILT, player.hullAngle, player.angle, player.size, false);
    }

    // 3.5 적 렌더링 및 체력바
    for (let enemy of enemies) {
        let ex = enemy.x + enemy.size/2;
        let ey = (enemy.y + enemy.size/2) * TILT;
        drawShipVector(ctx, ex, ey, enemy.hullAngle, enemy.angle, enemy.size, true, enemy.hullColor, enemy.sailColor);
        
        // 함선 정보 태그 & 체력바
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillRect(ex - 22, ey - 36, 44, 14);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(ex - 20, ey - 27, 40, 4);
        ctx.fillStyle = enemy.sailColor || '#ff3344';
        ctx.fillRect(ex - 20, ey - 27, Math.max(0, 40 * (enemy.hp / enemy.maxHp)), 4);
        
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9px "Nanum Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(enemy.shipTypeName ? enemy.shipTypeName.toUpperCase() : 'ENEMY', ex, ey - 27);
    }

    // 게임 오버 처리
    if (player.hp <= 0) {
        ctx.restore(); // 카메라 변환 복구
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'red';
        ctx.font = 'bold 48px monospace';
        ctx.textAlign = 'center';
        ctx.fillText("GAME OVER", canvas.width/2, canvas.height/2);
        ctx.font = '24px monospace';
        ctx.fillStyle = 'white';
        ctx.fillText("Refresh to Restart", canvas.width/2, canvas.height/2 + 40);
        return; // 루프 중지
    }

    // 스테이지 클리어 처리 (배 바로 위 떠있는 승리 뱃지 & 폭죽)
    if (isStageCleared) {
        renderStageClearOverlay(ctx);
    }

    // 4. 조준선, 목표 과녁 & 사거리 오버슛 색상 렌더링
    if (player.targetPoint && player.targetPoint.hasTarget && (mouse.down || player.isCharging || keys.Space)) {
        const shipCenterX = player.x + player.size/2;
        const shipCenterY = (player.y + player.size/2) * TILT;

        const w = WEAPONS[currentWeapon] || WEAPONS['missile'];
        const rad = player.angle * Math.PI / 180;

        // 클릭한 목표 지점 월드 좌표 (캔버스 translate(-camera.x, -camera.y * TILT) 적용 상태)
        const goalWx = player.targetPoint.worldX;
        const goalWy = player.targetPoint.worldY * TILT;
        const targetLimit = player.targetPoint.clampedDist || 400;

        ctx.save();
        
        // 1) 클릭한 영역의 과녁표시 렌더링 (Target Crosshair Reticle)
        ctx.beginPath();
        ctx.ellipse(goalWx, goalWy, 20, 20 * TILT, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0, 255, 204, 0.95)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // 과녁 십자선
        const csGoal = 12;
        ctx.strokeStyle = '#00ffcc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(goalWx, goalWy - csGoal * TILT);
        ctx.lineTo(goalWx, goalWy + csGoal * TILT);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(goalWx - csGoal, goalWy);
        ctx.lineTo(goalWx + csGoal, goalWy);
        ctx.stroke();

        ctx.fillStyle = '#00ffcc';
        ctx.font = '800 12px "Nanum Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 6;
        ctx.fillText('🎯 TARGET', goalWx, goalWy + 24);

        // 2) 차징 사거리 가이드선 & 차징 과녁 렌더링
        if (mouse.down || player.isCharging || keys.Space) {
            const currentDist = player.chargeDist || 0;
            const reticleWorldX = (player.x + player.size/2) + Math.cos(rad) * currentDist;
            const reticleWorldY = (player.y + player.size/2) + Math.sin(rad) * currentDist;
            const reticleWx = reticleWorldX;
            const reticleWy = reticleWorldY * TILT;

            let ratio = currentDist / targetLimit;
            
            // 상태별 색상 및 타이틀 (Yellow -> Neon Cyan -> Crimson Red)
            let strokeColor = 'rgba(255, 204, 0, 0.85)';
            let statusBadge = `AIMING (${Math.round(ratio * 100)}%)`;
            let mainColor = '#ffcc00';

            if (ratio >= 0.9 && ratio <= 1.1) {
                strokeColor = 'rgba(0, 255, 204, 0.95)';
                statusBadge = '🎯 LOCKED ON';
                mainColor = '#00ffcc';
            } else if (ratio > 1.1) {
                strokeColor = 'rgba(255, 51, 68, 0.95)';
                statusBadge = '⚠️ OVER SHOOT!';
                mainColor = '#ff3344';
            }

            // 경로 점선 레이저 가이드선
            ctx.beginPath();
            ctx.moveTo(shipCenterX, shipCenterY);
            ctx.lineTo(reticleWx, reticleWy);
            ctx.lineWidth = ratio > 1.1 ? 3 : 2;
            ctx.strokeStyle = strokeColor;
            ctx.setLineDash([6, 8]);
            ctx.stroke();
            ctx.setLineDash([]);

            // 실시간 차징 과녁 링 (Reticle)
            const pulse = (timeTick % 30) / 30;
            ctx.beginPath();
            ctx.ellipse(reticleWx, reticleWy, 16 + pulse * 4, (16 + pulse * 4) * TILT, 0, 0, Math.PI * 2);
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 2.5;
            ctx.stroke();

            // 뱃지 상태 텍스트
            ctx.fillStyle = mainColor;
            ctx.font = '800 12px "Nanum Gothic", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(statusBadge, reticleWx, reticleWy - 20);
        }

        ctx.restore();
    }

    // 5. 발사체
    let sortedProj = [...projectiles].sort((a,b) => a.y - b.y);
    for (let p of sortedProj) {
        let sx = p.x;
        let sy = p.y * TILT;
        let sz = p.z || 0;
        let w = p.weapon;

        if (!w.isTorpedo) {
            // 바닥 그림자
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.beginPath();
            ctx.ellipse(sx, sy, w.size, w.size * TILT, 0, 0, Math.PI*2);
            ctx.fill();

            const visualY = sy - sz;
            
            ctx.shadowColor = w.colorCore;
            ctx.shadowBlur = 15;
            ctx.fillStyle = w.colorBase;
            ctx.beginPath();
            ctx.arc(sx, visualY, w.size, 0, Math.PI*2);
            ctx.fill();
            
            ctx.shadowBlur = 0;
            ctx.fillStyle = w.colorCore;
            ctx.beginPath();
            ctx.arc(sx, visualY, w.size/1.5, 0, Math.PI*2);
            ctx.fill();
        } else {
            // === 수중 어뢰 연출 (Underwater Torpedo Graphic) ===
            ctx.save();
            // 1. 수면 위 어뢰 기포 트레일 (Bubble Wake)
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 6]);
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - p.vx * 3, sy - p.vy * 3 * TILT);
            ctx.stroke();
            ctx.setLineDash([]);

            // 2. 수면 파문 (Surface Ripples)
            let rip = (timeTick * 0.15 + sx * 0.1) % 1;
            ctx.strokeStyle = `rgba(120, 230, 255, ${(1 - rip) * 0.5})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.ellipse(sx, sy, (w.size + 3) * (0.8 + rip * 0.6), (w.size + 3) * TILT * (0.8 + rip * 0.6), 0, 0, Math.PI * 2);
            ctx.stroke();

            // 3. 물밑 반투명 청록색 조명 (Underwater Glow)
            ctx.fillStyle = 'rgba(0, 200, 255, 0.35)';
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2, w.size * 1.3, w.size * 1.3 * TILT, 0, 0, Math.PI * 2);
            ctx.fill();

            // 4. 수중 짙은 어뢰 실루엣 (Submerged Torpedo Body)
            ctx.fillStyle = 'rgba(12, 30, 50, 0.85)';
            ctx.beginPath();
            ctx.ellipse(sx, sy + 1, w.size * 0.85, w.size * 0.85 * TILT, 0, 0, Math.PI * 2);
            ctx.fill();

            // 5. 수중 기포 하이라이트 (White Propeller Bubbles)
            ctx.fillStyle = 'rgba(240, 255, 255, 0.9)';
            ctx.beginPath();
            ctx.arc(sx - p.vx * 0.8, sy - p.vy * 0.8 * TILT, 2, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
        }
    }

    // 6. 폭발 파티클 (입체 공간 렌더링)
    let sortedExp = [...explosions].sort((a,b) => a.y - b.y);
    for (let exp of sortedExp) {
        let sx = exp.x;
        let sy = exp.y * TILT - (exp.z || 0);

        if (exp.type === 'foam_wake') {
            let pct = 1 - exp.life;
            let currentSize = exp.size + (exp.maxSize - exp.size) * pct;
            ctx.fillStyle = `rgba(235, 250, 255, ${exp.life * 0.45})`;
            ctx.beginPath();
            ctx.ellipse(sx, sy, currentSize, currentSize * TILT, 0, 0, Math.PI * 2);
            ctx.fill();
        } else if (exp.type === 'text') {
            ctx.fillStyle = exp.color;
            ctx.globalAlpha = Math.max(0, exp.life);
            ctx.font = 'bold 20px "Nanum Gothic", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(exp.text, sx, sy - (1 - exp.life) * 40);
            ctx.globalAlpha = 1;
        } else if (exp.type === 'bow_wave') {
            let pct = 1 - exp.life;
            let currentSize = exp.size + (exp.maxSize - exp.size) * pct;
            ctx.strokeStyle = `rgba(160, 235, 255, ${exp.life * 0.55})`;
            ctx.lineWidth = 2 * exp.life;
            ctx.beginPath();
            ctx.ellipse(sx, sy, currentSize, currentSize * TILT, 0, 0, Math.PI * 2);
            ctx.stroke();
        } else if (exp.color === 'ring') {
            ctx.strokeStyle = exp.baseColor;
            ctx.lineWidth = 3 * exp.life;
            ctx.globalAlpha = exp.life;
            ctx.beginPath();
            let radius = exp.size * (1 - exp.life); // 점점 커짐
            ctx.ellipse(sx, sy, radius, radius * TILT, 0, 0, Math.PI*2);
            ctx.stroke();
            ctx.globalAlpha = 1.0;
        } else {
            ctx.fillStyle = exp.color || `rgba(0, 255, 204, ${exp.life})`;
            ctx.beginPath();
            ctx.arc(sx, sy, exp.size, 0, Math.PI*2);
            ctx.fill();
        }
    }
    ctx.restore();

    // 7. 미니맵 렌더링
    drawMinimap();
}

// === 미니맵 렌더링 함수 ===
const minimapCanvas = document.getElementById('minimapCanvas');
const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

function drawMinimap() {
    if (!minimapCanvas || !minimapCtx) return;
    const mw = minimapCanvas.width;
    const mh = minimapCanvas.height;
    
    const scaleX = mw / WORLD_WIDTH;
    const scaleY = mh / WORLD_HEIGHT;
    
    // 바다 배경
    minimapCtx.fillStyle = '#081220';
    minimapCtx.fillRect(0, 0, mw, mh);
    
    // 격자선
    minimapCtx.strokeStyle = 'rgba(0, 210, 255, 0.1)';
    minimapCtx.lineWidth = 1;
    for (let x = 0; x < mw; x += 30) {
        minimapCtx.beginPath();
        minimapCtx.moveTo(x, 0); minimapCtx.lineTo(x, mh);
        minimapCtx.stroke();
    }
    for (let y = 0; y < mh; y += 25) {
        minimapCtx.beginPath();
        minimapCtx.moveTo(0, y); minimapCtx.lineTo(mw, y);
        minimapCtx.stroke();
    }
    
    // 섬 렌더링 (초록 사각형)
    minimapCtx.fillStyle = '#2e6628';
    for (let island of islands) {
        minimapCtx.fillRect(island.x * scaleX, island.y * scaleY, island.w * scaleX, island.h * scaleY);
    }
    
    // 적 렌더링 (빨간 도트 & 파문)
    for (let enemy of enemies) {
        let ex = (enemy.x + enemy.size/2) * scaleX;
        let ey = (enemy.y + enemy.size/2) * scaleY;
        
        minimapCtx.fillStyle = '#ff3344';
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, 3, 0, Math.PI * 2);
        minimapCtx.fill();
        
        // 펄스 링
        let p = (timeTick * 0.05 + ex) % 1;
        minimapCtx.strokeStyle = `rgba(255, 51, 68, ${(1 - p) * 0.8})`;
        minimapCtx.lineWidth = 1;
        minimapCtx.beginPath();
        minimapCtx.arc(ex, ey, 3 + p * 5, 0, Math.PI * 2);
        minimapCtx.stroke();
    }
    
    // 플레이어 렌더링 (시안 도트 & 방향선 & 펄스)
    if (player.hp > 0) {
        let px = (player.x + player.size/2) * scaleX;
        let py = (player.y + player.size/2) * scaleY;
        
        // 방향선
        minimapCtx.strokeStyle = '#00f0ff';
        minimapCtx.lineWidth = 1.5;
        minimapCtx.beginPath();
        minimapCtx.moveTo(px, py);
        minimapCtx.lineTo(px + Math.cos(player.angle * Math.PI / 180) * 10, py + Math.sin(player.angle * Math.PI / 180) * 10);
        minimapCtx.stroke();
        
        // 도트
        minimapCtx.fillStyle = '#00f0ff';
        minimapCtx.beginPath();
        minimapCtx.arc(px, py, 4, 0, Math.PI * 2);
        minimapCtx.fill();
    }
    
    // 카메라 뷰포트 영역 (노란 사각형)
    let camX = camera.x * scaleX;
    let camY = camera.y * scaleY;
    let camW = canvas.width * scaleX;
    let camH = canvas.height * scaleY;
    
    minimapCtx.strokeStyle = 'rgba(255, 215, 0, 0.85)';
    minimapCtx.lineWidth = 1.5;
    minimapCtx.strokeRect(camX, camY, camW, camH);
    
    // 레이더 레이저 스캔 빔 연출
    if (player.hp > 0) {
        let px = (player.x + player.size/2) * scaleX;
        let py = (player.y + player.size/2) * scaleY;
        const sweepAngle = (timeTick * 0.04) % (Math.PI * 2);
        minimapCtx.fillStyle = 'rgba(0, 240, 255, 0.08)';
        minimapCtx.beginPath();
        minimapCtx.moveTo(px, py);
        minimapCtx.arc(px, py, 35, sweepAngle, sweepAngle + 0.3);
        minimapCtx.closePath();
        minimapCtx.fill();
    }
}

let gamePaused = false;

function gameLoop() {
    if (!gamePaused) {
        update();
        draw();
    }
    requestAnimationFrame(gameLoop);
}

// === 함선 스탯 패널 함수 ===
function openStatusPanel() {
    gamePaused = true;
    const overlay = document.getElementById('status-overlay');
    const nameEl  = document.getElementById('status-ship-name');
    const rowsEl  = document.getElementById('status-rows');
    const t = playerShipType;

    nameEl.textContent = t.name;

    const stats = [
        { name: '속도',     value: t.speed,        max: 5.0,  color: '#00d2ff', unit: '' },
        { name: '선회력',   value: t.turnRate,     max: 0.22, color: '#7bc8ff', unit: '' },
        { name: '가속도',   value: t.acceleration, max: 0.22, color: '#44eabb', unit: '' },
        { name: '체력',     value: t.maxHp,        max: 320,  color: '#ff4d6d', unit: '' },
        { name: '장갑',     value: t.armor*100,    max: 80,   color: '#a78bfa', unit: '%' },
        { name: '시야',     value: t.sightRange,   max: 280,  color: '#fcd34d', unit: '' },
        { name: '공거속도', value: t.cooldownMult, max: 1.6,  color: '#f97316', unit: 'x', invert: true },
    ];

    rowsEl.innerHTML = stats.map(s => {
        let pct = Math.round((s.invert
            ? (2.0 - s.value) / (2.0 - 0.7)
            : s.value / s.max) * 100);
        pct = Math.max(5, Math.min(100, pct));
        const disp = s.unit === '%' ? `${Math.round(s.value)}%`
                   : s.unit === 'x' ? `${s.value.toFixed(1)}x`
                   : `${Number.isInteger(s.value) ? s.value : s.value.toFixed(2)}`;
        return `<div class="stat-row">
            <span class="stat-name">${s.name}</span>
            <div class="stat-bar-bg"><div class="stat-bar-fill" style="width:${pct}%;background:${s.color}"></div></div>
            <span class="stat-value">${disp}</span>
        </div>`;
    }).join('');

    overlay.classList.add('open');
}

function closeStatusPanel() {
    document.getElementById('status-overlay').classList.remove('open');
    gamePaused = false;
}

// 오프스크린 캔버스로 섬 미리 그리기 (벡터 기반)
const islandCanvas = document.createElement('canvas');
islandCanvas.width = 800; 
islandCanvas.height = 600;
const islandCtx = islandCanvas.getContext('2d');
// 안티앨리어싱 활성화 (HD 퀄리티)
islandCtx.imageSmoothingEnabled = true;

// 커스텀 부드러운 다각형 그리기 헬퍼 함수
function drawSmoothShape(ctx, pts, yOffset, scaleY) {
    ctx.beginPath();
    let xc = (pts[0].x + pts[pts.length-1].x) / 2;
    let yc = (pts[0].y + pts[pts.length-1].y) / 2;
    ctx.moveTo(xc, yc * scaleY - yOffset);
    
    for (let i = 0; i < pts.length; i++) {
        let nextIdx = (i + 1) % pts.length;
        let xcNext = (pts[i].x + pts[nextIdx].x) / 2;
        let ycNext = (pts[i].y + pts[nextIdx].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y * scaleY - yOffset, xcNext, ycNext * scaleY - yOffset);
    }
    ctx.fill();
}

function renderIslands() {
    islandCtx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT * TILT);
    
    let sortedIslands = [...islands].sort((a,b) => a.y - b.y);

    for (let island of sortedIslands) {
        const cx = island.x + island.w/2;
        const cy = island.y + island.h/2;
        
        // 섬 모양을 유기적으로 만들기 위한 노이즈 점 생성
        const points = [];
        const numPoints = 16;
        for (let i = 0; i < numPoints; i++) {
            const angle = (i / numPoints) * Math.PI * 2;
            const radiusMod = 1 + (Math.sin(angle * 3) * 0.2 + Math.cos(angle * 5) * 0.1);
            const rX = (island.w/2) * radiusMod;
            const rY = (island.h/2) * radiusMod;
            points.push({
                x: cx + Math.cos(angle) * rX,
                y: cy + Math.sin(angle) * rY
            });
        }

        // 1. 바다 거품 (Foam) - 약간 더 큰 반경으로 투명하게 그림
        const foamPoints = points.map(p => ({ x: cx + (p.x-cx)*1.3, y: cy + (p.y-cy)*1.3 }));
        islandCtx.fillStyle = 'rgba(224, 247, 250, 0.4)';
        drawSmoothShape(islandCtx, foamPoints, 0, TILT);
        
        // 2. 모래사장 (Beach)
        const beachPoints = points.map(p => ({ x: cx + (p.x-cx)*1.1, y: cy + (p.y-cy)*1.1 }));
        islandCtx.fillStyle = PALETTE.beach;
        drawSmoothShape(islandCtx, beachPoints, 0, TILT);

        // 3. 입체 절벽 (Cliff 3D Extrusion)
        const cliffHeight = 40;
        islandCtx.fillStyle = PALETTE.cliffShadow;
        
        // 절벽 입체감 (바닥부터 높이까지 이어지는 벽)
        islandCtx.beginPath();
        for (let i = 0; i < points.length; i++) {
            let p = points[i];
            let nextP = points[(i+1)%points.length];
            // 아래쪽 벽면만 그리기 위해
            if (p.y > cy) {
                islandCtx.moveTo(p.x, p.y * TILT);
                islandCtx.lineTo(nextP.x, nextP.y * TILT);
                islandCtx.lineTo(nextP.x, nextP.y * TILT - cliffHeight);
                islandCtx.lineTo(p.x, p.y * TILT - cliffHeight);
            }
        }
        islandCtx.fill();

        // 4. 섬 윗면 (Grass)
        islandCtx.fillStyle = PALETTE.grass;
        drawSmoothShape(islandCtx, points, cliffHeight, TILT);
        
        // 5. 숲 (Forest Canopy)
        islandCtx.shadowColor = 'rgba(0,0,0,0.5)';
        islandCtx.shadowBlur = 15;
        islandCtx.shadowOffsetY = 10;
        
        const canopyPoints = points.map(p => ({ x: cx + (p.x-cx)*0.6, y: cy + (p.y-cy)*0.6 }));
        islandCtx.fillStyle = '#1e7514'; // Dark green canopy
        drawSmoothShape(islandCtx, canopyPoints, cliffHeight + 15, TILT);
        
        islandCtx.shadowColor = 'transparent';
        const highlightPoints = points.map(p => ({ x: cx - 10 + (p.x-cx)*0.4, y: cy - 10 + (p.y-cy)*0.4 }));
        islandCtx.fillStyle = '#4c9927'; // Highlight canopy
        drawSmoothShape(islandCtx, highlightPoints, cliffHeight + 25, TILT);
    }
}
// 심 생성 후 초기화
generateIslands();

// 게임 초기화
updateStage(1);
uiHp.style.width = '100%';
player.hp = player.maxHp;

// 게임 루프 시작!
gameLoop();


// ====================================================
// 민주주의 국가 랜드마크 3D 입체 벡터 그리기 함수
// ====================================================
function drawLandmarks(ctx) {
    for (let island of islands) {
        if (island.landmark) {
            let ix = island.x + island.w / 2;
            let iy = (island.y + island.h / 2) * TILT - 20;

            // 월드 카메라 범위 내 렌더링
            drawLandmarkStructure(ctx, island.landmark.type, ix, iy, island.flag, island.landmark.color);

            // 랜드마크 명칭 뱃지 (e.g. 🇰🇷 [롯데월드타워])
            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
            ctx.shadowBlur = 6;
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 12px "Nanum Gothic", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`${island.flag} [ ${island.landmark.name} ]`, ix, iy + 25);
            ctx.restore();
        }
    }
}

function drawLandmarkStructure(ctx, lmType, x, y, flag, color) {
    ctx.save();
    ctx.translate(x, y);

    switch (lmType) {
        case 'lotte_tower': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(0, 5, 20, 8, 0, 0, Math.PI * 2);
            ctx.fill();

            let grad = ctx.createLinearGradient(-12, 0, 12, 0);
            grad.addColorStop(0, '#78909c');
            grad.addColorStop(0.3, '#b0bec5');
            grad.addColorStop(0.7, '#e0f7fa');
            grad.addColorStop(1, '#546e7a');
            ctx.fillStyle = grad;

            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.lineTo(16, 0);
            ctx.lineTo(8, -75);
            ctx.lineTo(-8, -75);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, -75);
            ctx.stroke();

            ctx.fillStyle = '#cfd8dc';
            ctx.fillRect(-6, -85, 4, 10);
            ctx.fillRect(2, -85, 4, 10);
            ctx.fillStyle = '#ff1744';
            ctx.fillRect(-1, -88, 2, 3);
            break;
        }
        case 'gyeongbokgung': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-22, -2, 44, 8);

            ctx.fillStyle = '#9e9e9e';
            ctx.fillRect(-20, -8, 40, 8);
            ctx.fillStyle = '#e0e0e0';
            ctx.fillRect(-16, -6, 32, 6);

            ctx.fillStyle = '#b71c1c';
            ctx.fillRect(-16, -18, 32, 10);
            ctx.fillStyle = '#ffd54f';
            ctx.fillRect(-12, -16, 24, 6);

            ctx.fillStyle = '#263238';
            ctx.beginPath();
            ctx.moveTo(-22, -18);
            ctx.lineTo(22, -18);
            ctx.lineTo(18, -24);
            ctx.lineTo(-18, -24);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#b71c1c';
            ctx.fillRect(-12, -32, 24, 8);

            ctx.fillStyle = '#1a237e';
            ctx.beginPath();
            ctx.moveTo(-26, -32);
            ctx.quadraticCurveTo(0, -30, 26, -32);
            ctx.lineTo(18, -42);
            ctx.lineTo(-18, -42);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffd700';
            ctx.fillRect(-16, -44, 32, 2);
            break;
        }
        case 'statue_of_liberty': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.fillStyle = '#795548';
            ctx.fillRect(-10, -20, 20, 20);
            ctx.fillStyle = '#a1887f';
            ctx.fillRect(-8, -18, 16, 16);

            ctx.fillStyle = '#4db6ac';
            ctx.beginPath();
            ctx.moveTo(-6, -20);
            ctx.lineTo(6, -20);
            ctx.lineTo(4, -50);
            ctx.lineTo(-4, -50);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#26a69a';
            ctx.beginPath();
            ctx.arc(0, -52, 4, 0, Math.PI*2);
            ctx.fill();

            ctx.fillStyle = '#4db6ac';
            ctx.fillRect(4, -55, 3, 10);
            ctx.fillStyle = '#ff9800';
            ctx.beginPath();
            ctx.arc(5.5, -57, 4, 0, Math.PI*2);
            ctx.fill();
            ctx.fillStyle = '#ffff00';
            ctx.beginPath();
            ctx.arc(5.5, -57, 2, 0, Math.PI*2);
            ctx.fill();
            break;
        }
        case 'white_house': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-26, -2, 52, 6);

            ctx.fillStyle = '#eceff1';
            ctx.fillRect(-24, -22, 48, 20);

            ctx.fillStyle = '#cfd8dc';
            for (let i = -20; i <= 20; i += 8) {
                ctx.fillRect(i, -22, 3, 20);
            }

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(-12, -22);
            ctx.lineTo(0, -32);
            ctx.lineTo(12, -22);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#eceff1';
            ctx.beginPath();
            ctx.arc(0, -32, 7, Math.PI, 0);
            ctx.fill();
            break;
        }
        case 'tokyo_tower': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 18, 6, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.strokeStyle = '#d50000';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-18, 0);
            ctx.lineTo(-6, -35);
            ctx.moveTo(18, 0);
            ctx.lineTo(6, -35);
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(-10, -38, 20, 6);
            ctx.fillStyle = '#d50000';
            ctx.fillRect(-11, -35, 22, 3);

            ctx.lineWidth = 2;
            let currentY = -38;
            ['#ffffff', '#d50000', '#ffffff', '#d50000'].forEach(c => {
                ctx.strokeStyle = c;
                ctx.beginPath();
                ctx.moveTo(0, currentY);
                ctx.lineTo(0, currentY - 10);
                ctx.stroke();
                currentY -= 10;
            });
            break;
        }
        case 'fuji_castle': {
            ctx.fillStyle = '#3949ab';
            ctx.beginPath();
            ctx.moveTo(-35, 0);
            ctx.lineTo(0, -50);
            ctx.lineTo(35, 0);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(-12, -33);
            ctx.lineTo(0, -50);
            ctx.lineTo(12, -33);
            ctx.lineTo(6, -30);
            ctx.lineTo(0, -35);
            ctx.lineTo(-6, -30);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(-10, -18, 20, 18);
            ctx.fillStyle = '#263238';
            ctx.beginPath();
            ctx.moveTo(-14, -10);
            ctx.lineTo(14, -10);
            ctx.lineTo(10, -14);
            ctx.lineTo(-10, -14);
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(-7, -26, 14, 8);
            ctx.fillStyle = '#263238';
            ctx.beginPath();
            ctx.moveTo(-10, -26);
            ctx.lineTo(10, -26);
            ctx.lineTo(6, -30);
            ctx.lineTo(-6, -30);
            ctx.fill();
            break;
        }
        case 'eiffel_tower': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 20, 7, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.strokeStyle = '#6d4c41';
            ctx.lineWidth = 3;

            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.quadraticCurveTo(0, -15, 16, 0);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.lineTo(-6, -30);
            ctx.moveTo(16, 0);
            ctx.lineTo(6, -30);
            ctx.stroke();

            ctx.fillStyle = '#8d6e63';
            ctx.fillRect(-10, -30, 20, 4);

            ctx.beginPath();
            ctx.moveTo(-6, -30);
            ctx.lineTo(-2, -55);
            ctx.moveTo(6, -30);
            ctx.lineTo(2, -55);
            ctx.stroke();

            ctx.fillRect(-5, -55, 10, 3);
            ctx.strokeStyle = '#8d6e63';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -55);
            ctx.lineTo(0, -72);
            ctx.stroke();
            break;
        }
        case 'arc_de_triomphe': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-18, -2, 36, 6);

            ctx.fillStyle = '#d7ccc8';
            ctx.fillRect(-16, -24, 32, 24);

            ctx.fillStyle = '#4e342e';
            ctx.beginPath();
            ctx.arc(0, -10, 7, Math.PI, 0);
            ctx.lineTo(7, 0);
            ctx.lineTo(-7, 0);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = '#efebe9';
            ctx.fillRect(-18, -27, 36, 4);
            break;
        }
        case 'big_ben': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-10, -2, 20, 6);

            ctx.fillStyle = '#d7ccc8';
            ctx.fillRect(-8, -50, 16, 50);

            ctx.fillStyle = '#ffd700';
            ctx.beginPath();
            ctx.arc(0, -40, 5, 0, Math.PI*2);
            ctx.fill();
            ctx.fillStyle = '#3e2723';
            ctx.beginPath();
            ctx.arc(0, -40, 3.5, 0, Math.PI*2);
            ctx.fill();

            ctx.fillStyle = '#263238';
            ctx.beginPath();
            ctx.moveTo(-9, -50);
            ctx.lineTo(0, -68);
            ctx.lineTo(9, -50);
            ctx.closePath();
            ctx.fill();
            break;
        }
        case 'tower_bridge': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-26, -2, 52, 6);

            ctx.fillStyle = '#cfd8dc';
            ctx.fillRect(-20, -32, 12, 32);
            ctx.fillRect(8, -32, 12, 32);

            ctx.fillStyle = '#37474f';
            ctx.beginPath();
            ctx.moveTo(-22, -32); ctx.lineTo(-14, -42); ctx.lineTo(-6, -32); ctx.fill();
            ctx.beginPath();
            ctx.moveTo(6, -32); ctx.lineTo(14, -42); ctx.lineTo(22, -32); ctx.fill();

            ctx.fillStyle = '#b0bec5';
            ctx.fillRect(-8, -30, 16, 4);

            ctx.strokeStyle = '#0288d1';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(-20, -15); ctx.lineTo(-30, 0);
            ctx.moveTo(20, -15); ctx.lineTo(30, 0);
            ctx.stroke();
            break;
        }
        case 'colosseum': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 25, 10, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.fillStyle = '#bcaaa4';
            ctx.beginPath();
            ctx.ellipse(0, -10, 24, 14, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.fillStyle = '#4e342e';
            ctx.beginPath();
            ctx.ellipse(0, -10, 16, 8, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.fillStyle = '#d7ccc8';
            ctx.beginPath();
            ctx.ellipse(0, -12, 24, 14, 0, Math.PI, Math.PI*2);
            ctx.fill();
            ctx.fillStyle = '#3e2723';
            for (let a = Math.PI; a <= Math.PI*2; a += 0.3) {
                let ax = Math.cos(a) * 20;
                let ay = -12 + Math.sin(a) * 10;
                ctx.fillRect(ax - 1.5, ay - 3, 3, 6);
            }
            break;
        }
        case 'leaning_tower': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 14, 5, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.save();
            ctx.rotate(12 * Math.PI / 180);

            ctx.fillStyle = '#eceff1';
            ctx.fillRect(-8, -48, 16, 48);

            ctx.fillStyle = '#b0bec5';
            for (let h = -8; h >= -48; h -= 8) {
                ctx.fillRect(-9, h, 18, 2);
            }

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(-6, -54, 12, 6);

            ctx.restore();
            break;
        }
        case 'opera_house': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(0, 2, 28, 8, 0, 0, Math.PI*2);
            ctx.fill();

            ctx.fillStyle = '#78909c';
            ctx.fillRect(-26, -6, 52, 6);

            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = 'rgba(0,0,0,0.2)'; ctx.shadowBlur = 5;

            [-12, 0, 12].forEach((offsetX, idx) => {
                let h = 18 + idx * 4;
                ctx.beginPath();
                ctx.moveTo(offsetX - 10, -6);
                ctx.quadraticCurveTo(offsetX, -6 - h, offsetX + 10, -6);
                ctx.closePath();
                ctx.fill();
            });
            ctx.shadowBlur = 0;
            break;
        }
        case 'harbour_bridge': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-28, -2, 56, 6);

            ctx.fillStyle = '#90a4ae';
            ctx.fillRect(-28, -24, 8, 24);
            ctx.fillRect(20, -24, 8, 24);

            ctx.strokeStyle = '#37474f';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-20, -10);
            ctx.quadraticCurveTo(0, -36, 20, -10);
            ctx.stroke();

            ctx.fillStyle = '#546e7a';
            ctx.fillRect(-28, -10, 56, 4);
            break;
        }
        case 'great_wall': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-22, -2, 44, 6);
            ctx.fillStyle = '#8d6e63';
            ctx.fillRect(-20, -15, 40, 15);
            ctx.fillStyle = '#5d4037';
            for (let i = -20; i < 20; i += 8) {
                ctx.fillRect(i, -18, 4, 3);
            }
            break;
        }
        case 'forbidden_city': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-22, -2, 44, 6);
            ctx.fillStyle = '#b71c1c';
            ctx.fillRect(-18, -12, 36, 12);
            ctx.fillStyle = '#ffca28';
            ctx.beginPath();
            ctx.moveTo(-22, -12);
            ctx.lineTo(22, -12);
            ctx.lineTo(16, -24);
            ctx.lineTo(-16, -24);
            ctx.fill();
            break;
        }
        case 'generic_tower': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath(); ctx.ellipse(0, 3, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = color || '#cfd8dc';
            ctx.fillRect(-8, -40, 16, 40);
            ctx.fillStyle = '#263238';
            ctx.fillRect(-4, -60, 8, 20);
            ctx.fillStyle = '#ff1744';
            ctx.beginPath(); ctx.arc(0, -62, 3, 0, Math.PI * 2); ctx.fill();
            break;
        }
        case 'generic_palace': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath(); ctx.ellipse(0, 3, 22, 8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#795548';
            ctx.fillRect(-18, -15, 36, 15);
            ctx.fillStyle = color || '#d32f2f';
            ctx.beginPath();
            ctx.moveTo(-22, -15);
            ctx.lineTo(22, -15);
            ctx.lineTo(14, -28);
            ctx.lineTo(-14, -28);
            ctx.closePath();
            ctx.fill();
            break;
        }
        case 'generic_bridge': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-30, -2, 60, 6);
            ctx.fillStyle = color || '#90caf9';
            ctx.fillRect(-20, -30, 6, 30);
            ctx.fillRect(14, -30, 6, 30);
            ctx.strokeStyle = color || '#90caf9';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-30, -10);
            ctx.quadraticCurveTo(0, -30, 30, -10);
            ctx.stroke();
            ctx.fillStyle = '#607d8b';
            ctx.fillRect(-30, -10, 60, 4);
            break;
        }
        case 'generic_monument': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath(); ctx.ellipse(0, 3, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = color || '#9e9e9e';
            ctx.beginPath();
            ctx.moveTo(-12, 0);
            ctx.lineTo(12, 0);
            ctx.lineTo(6, -30);
            ctx.lineTo(-6, -30);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#e0e0e0';
            ctx.beginPath();
            ctx.arc(0, -35, 6, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
        case 'generic_nature': {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath(); ctx.ellipse(0, 3, 24, 10, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = color || '#4caf50';
            ctx.beginPath();
            ctx.moveTo(-20, 0);
            ctx.lineTo(20, 0);
            ctx.lineTo(0, -40);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(-8, -24);
            ctx.lineTo(8, -24);
            ctx.lineTo(0, -40);
            ctx.closePath();
            ctx.fill();
            break;
        }
    }

    const flagY = lmType === 'lotte_tower' ? -98 : lmType === 'eiffel_tower' ? -80 : -68;
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 13px "Nanum Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${flag}`, 0, flagY);

    ctx.restore();
}

// ====================================================
// 스테이지 클리어 배 위 3D 떠있는 뱃지 렌더링 함수
// ====================================================
function renderStageClearOverlay(ctx) {
    if (!isStageCleared) return;

    const pSx = (player.x + player.size/2) - camera.x;
    const pSy = (player.y + player.size/2) * TILT - camera.y;

    // 축하 폭죽 파티클
    if (Math.random() > 0.4) {
        explosions.push({
            x: player.x + (Math.random() - 0.5) * 120,
            y: player.y + (Math.random() - 0.5) * 120,
            z: 30 + Math.random() * 50,
            vx: (Math.random() - 0.5) * 3,
            vy: (Math.random() - 0.5) * 3,
            vz: 2 + Math.random() * 3,
            life: 1.0,
            lifeDecay: 0.02,
            size: 3 + Math.random() * 3,
            color: ['#ffd700', '#ff4444', '#00e5ff', '#76ff03', '#e040fb'][Math.floor(Math.random() * 5)]
        });
    }

    ctx.save();

    // 1. 플레이어 배 수면에 황금빛 승리 후광
    const pulse = Math.sin(Date.now() * 0.005) * 8;
    ctx.fillStyle = 'rgba(255, 215, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(pSx, pSy, 85 + pulse, (85 + pulse) * TILT, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. 배 바로 위 연결 점선 레이
    const bx = Math.max(180, Math.min(canvas.width - 180, pSx));
    const by = Math.max(110, pSy - 110);
    const bw = 330;
    const bh = 135;

    ctx.strokeStyle = 'rgba(255, 215, 0, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(pSx, pSy - 20);
    ctx.lineTo(bx, by + bh/2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. 승리 뱃지 박스
    ctx.shadowColor = 'rgba(255, 200, 0, 0.9)';
    ctx.shadowBlur = 25;

    ctx.fillStyle = 'rgba(15, 10, 5, 0.92)';
    ctx.strokeStyle = '#ffd700';
    ctx.lineWidth = 3;

    ctx.beginPath();
    if (ctx.roundRect) {
        ctx.roundRect(bx - bw/2, by - bh/2, bw, bh, 10);
    } else {
        ctx.rect(bx - bw/2, by - bh/2, bw, bh);
    }
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    const nation = getStageNation(currentStage);

    // 4. 타이틀 텍스트
    ctx.fillStyle = '#ffd700';
    ctx.font = '800 22px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`★ STAGE ${currentStage} CLEARED! ★`, bx, by - bh/2 + 32);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px "Nanum Gothic", sans-serif';
    let landmarkNames = nation.landmarks.map(l => l.name).join(', ');
    ctx.fillText(`${nation.flag} ${nation.country} (${landmarkNames}) 해역 정복!`, bx, by - bh/2 + 58);

    ctx.fillStyle = '#00e5ff';
    ctx.font = '700 13px "Nanum Gothic", sans-serif';
    ctx.fillText(`💚 내구도 30% 회복 완료`, bx, by - bh/2 + 82);

    ctx.fillStyle = '#ffea00';
    ctx.font = '800 14px "Nanum Gothic", sans-serif';
    ctx.fillText(`[ ENTER ] 키를 눌러 다음 해역으로 진행`, bx, by - bh/2 + 114);

    ctx.restore();
}

