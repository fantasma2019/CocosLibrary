import { _decorator, BoxCollider, BoxCollider2D, Component, Node, Prefab, UITransform, Vec3, instantiate, math } from 'cc';
import { EDITOR } from 'cc/env';
const { ccclass, property, executeInEditMode } = _decorator;

@ccclass('RandomSctter')
@executeInEditMode(true)
export class RandomSctter extends Component {
    @property({ type: Node, tooltip: '散布范围节点，需挂载 BoxCollider2D 或 BoxCollider' })
    areaNode: Node | null = null;

    @property({ type: [Prefab], tooltip: '要生成并散布的预制体列表' })
    prefabs: Prefab[] = [];

    @property({ type: Node, tooltip: '生成节点的父节点（不填则用当前节点）' })
    spawnParent: Node | null = null;

    @property({ tooltip: '散布数量，0 表示全部列表' })
    scatterCount = 0;

    @property({ tooltip: '是否清理上次生成的节点' })
    clearPrevious = true;

    @property({ tooltip: '启动时自动散布' })
    scatterOnStart = true;

    @property({ tooltip: '编辑器下自动散布（非运行态也生效）' })
    scatterInEditor = false;

    @property({ tooltip: '编辑器中改动参数自动刷新' })
    editorAutoRefresh = true;

    @property({ tooltip: '编辑器里勾选一次，立即执行散布' })
    scatterOnceInEditor = false;

    @property({ tooltip: '最小间距，0 表示不限制' })
    minDistance = 0;

    @property({ tooltip: '每个目标尝试次数' })
    maxTries = 30;

    @property({ tooltip: '随机 Y 轴旋转（适合 2D）' })
    randomRotationY = false;

    @property({ tooltip: '随机等比缩放' })
    randomScale = false;

    @property({ tooltip: '缩放最小值' })
    scaleMin = 1;

    @property({ tooltip: '缩放最大值' })
    scaleMax = 1;

    onEnable() {
        if (EDITOR && this.scatterInEditor) {
            this.scatter();
        }
    }

    onValidate() {
        if (!EDITOR) {
            return;
        }

        if (this.scatterOnceInEditor) {
            this.scatterOnceInEditor = false;
            this.scatter();
            return;
        }

        if (this.scatterInEditor && this.editorAutoRefresh) {
            this.scatter();
        }
    }

    start() {
        if (this.scatterOnStart) {
            this.scatter();
        }
    }

    private spawned: Node[] = [];

    scatter() {
        if (!this.areaNode) {
            console.warn('[RandomSctter] areaNode 未设置');
            return;
        }

        const bounds = this.getScatterBounds(this.areaNode);
        if (!bounds) {
            console.warn('[RandomSctter] 未找到 BoxCollider2D/BoxCollider 或 UITransform');
            return;
        }

        const validPrefabs = this.prefabs.filter((p) => !!p);
        if (validPrefabs.length === 0) {
            console.warn('[RandomSctter] prefabs 为空，无法生成散布对象');
            return;
        }

        if (this.clearPrevious) {
            this.clearSpawned();
        }

        const count = this.scatterCount > 0 ? this.scatterCount : validPrefabs.length;
        const placed: Vec3[] = [];
        const parent = this.spawnParent ?? this.node;

        for (let i = 0; i < count; i++) {
            const prefab = validPrefabs[math.randomRangeInt(0, validPrefabs.length)];
            const node = instantiate(prefab);
            parent.addChild(node);
            const currentWorld = node.worldPosition.clone();
            let placedPos = currentWorld.clone();

            for (let t = 0; t < Math.max(1, this.maxTries); t++) {
                const candidate = this.randomPoint(bounds, currentWorld.z);
                if (this.minDistance <= 0 || this.isFarEnough(candidate, placed)) {
                    placedPos = candidate;
                    break;
                }
                placedPos = candidate;
            }

            node.setWorldPosition(placedPos);

            if (this.randomRotationY) {
                const angle = math.randomRange(0, 360);
                node.setRotationFromEuler(0, angle, 0);
            }

            if (this.randomScale) {
                const s = math.randomRange(this.scaleMin, this.scaleMax);
                node.setScale(s, s, s);
            }

            placed.push(placedPos);
            this.spawned.push(node);
        }
    }

    private clearSpawned() {
        if (this.spawned.length === 0) {
            return;
        }
        for (const node of this.spawned) {
            if (node && node.isValid) {
                node.removeFromParent();
                node.destroy();
            }
        }
        this.spawned.length = 0;
    }

    private isFarEnough(candidate: Vec3, placed: Vec3[]) {
        const minDistSq = this.minDistance * this.minDistance;
        for (const p of placed) {
            const dx = candidate.x - p.x;
            const dy = candidate.y - p.y;
            if (dx * dx + dy * dy < minDistSq) {
                return false;
            }
        }
        return true;
    }

    private randomPoint(bounds: { center: Vec3; size: Vec3 }, keepZ: number) {
        const halfX = bounds.size.x * 0.5;
        const halfY = bounds.size.y * 0.5;
        const halfZ = bounds.size.z * 0.5;
        const x = bounds.center.x + math.randomRange(-halfX, halfX);
        const y = 0;
        const z = bounds.size.z > 0 ? bounds.center.z + math.randomRange(-halfZ, halfZ) : keepZ;
        return new Vec3(x, y, z);
    }

    private getScatterBounds(node: Node): { center: Vec3; size: Vec3 } | null {
        const box2d = node.getComponent(BoxCollider2D);
        if (box2d && box2d.worldAABB) {
            const aabb = box2d.worldAABB;
            const center = new Vec3(aabb.x + aabb.width * 0.5, aabb.y + aabb.height * 0.5, node.worldPosition.z);
            const size = new Vec3(aabb.width, aabb.height, 0);
            return { center, size };
        }

        const box3d = node.getComponent(BoxCollider);
        if (box3d && (box3d as any).worldBounds) {
            const bounds = (box3d as any).worldBounds;
            const center = bounds.center.clone();
            const size = bounds.halfExtents.clone().multiplyScalar(2);
            return { center, size };
        }

        if (box3d) {
            const center = node.worldPosition.clone().add(box3d.center);
            const size = box3d.size.clone();
            return { center, size };
        }

        const ui = node.getComponent(UITransform);
        if (ui) {
            const center = node.worldPosition.clone();
            const size = new Vec3(ui.contentSize.width, ui.contentSize.height, 0);
            return { center, size };
        }

        return null;
    }
}


