import { Champion } from '../sim/unit';
import type { ChampionDef } from './types';

const RUNE = 0x6fb8ff, STONE = 0xc8b48a;

export const odrun: ChampionDef = {
  id: 'odrun', name: 'Odrun', title: 'the Horned Bulwark', role: 'Vanguard', difficulty: 1, color: RUNE,
  blurb: 'Armour first, questions later. The hammer is for the questions.',
  stats: { maxHp: 640, maxMana: 320, hpRegen: 1.8, manaRegen: 1.8, attack: 62, armor: 36, ward: 32, attackSpeed: 0.64, moveSpeed: 335, range: 130 },
  growth: { maxHp: 108, maxMana: 45, hpRegen: 0.17, manaRegen: 0.15, attack: 3.4, armor: 4.6, ward: 2, bonusAttackSpeed: 0.025 },
  build: ['squireShield', 'redVial', 'boots', 'emberhelm', 'platedBoots', 'thornwall', 'spiritCrown', 'mountainHeart', 'aegis'],
  maxOrder: [0, 1, 2],
  passive: {
    name: 'Runic Plate',
    description: 'After 8 seconds without taking damage, gain a shield worth 9% of maximum health.',
    onTick(sim, self) {
      if (sim.now - self.lastHurtAt < 8 || self.buff('ballast')) return;
      sim.buff(self, self, { id: 'ballast', duration: 9999, shield: self.stats.maxHp * 0.09 });
    },
  },
  abilities: [
    {
      name: 'Earthsplitter',
      description: 'Crack the ground in a cone, dealing {damage} (+60% power, +50% attack) physical damage and slowing by 35% for 1.5 seconds.',
      values: { damage: [65, 100, 135, 170, 205] },
      targeting: 'direction', range: 430, size: 230, cooldown: [7, 6.5, 6, 5.5, 5], cost: [40, 43, 46, 49, 52], windup: 0.25, ai: 'damage',
      cast({ sim, caster, dx, dy, value }) {
        sim.fx('cone', caster, 430, 0.45, STONE, undefined, { dx, dy });
        for (const u of sim.enemiesInCone(caster, dx, dy, 430, 0.6)) {
          sim.damage(caster, u, value('damage') + caster.stats.power * 0.6 + caster.stats.attack * 0.5, 'physical');
          sim.buff(caster, u, { id: 'sluice', duration: 1.5, slow: 0.35 });
        }
      },
    },
    {
      name: 'Rune Ward',
      description: 'Gain a {shield} (+8% maximum health) shield and 20 armor for 3 seconds. When it ends, the runes burst for {steam} (+50% power) magic damage nearby.',
      values: { shield: [60, 90, 120, 150, 180], steam: [50, 80, 110, 140, 170] },
      targeting: 'self', range: 0, size: 300, cooldown: [14, 13, 12, 11, 10], cost: [50], windup: 0, instant: true, ai: 'shield',
      cast({ sim, caster, value }) {
        const steam = value('steam');
        sim.fx('ring', caster, 130, 0.5, RUNE);
        sim.buff(caster, caster, {
          id: 'boiler', duration: 3, stats: { armor: 20 }, shield: value('shield') + caster.stats.maxHp * 0.08,
          onEnd() {
            if (caster.dead) return;
            sim.fx('ring', caster, 300, 0.45, 0xa8dcff);
            for (const u of sim.enemiesIn(caster, caster, 300)) sim.damage(caster, u, steam + caster.stats.power * 0.5, 'magic');
          },
        });
      },
    },
    {
      name: 'Bullrush',
      description: 'Charge forward, stopping at the first enemy champion to deal {damage} (+70% power) magic damage and stun for {stun} seconds.',
      values: { damage: [60, 95, 130, 165, 200], stun: [0.8, 0.9, 1, 1.1, 1.2] },
      targeting: 'direction', range: 520, size: 80, cooldown: [15, 14, 13, 12, 11], cost: [60], windup: 0.1, ai: 'engage',
      cast({ sim, caster, dx, dy, value }) {
        const damage = value('damage') + caster.stats.power * 0.7, stun = value('stun');
        sim.dash(caster, { x: caster.x + dx * 520, y: caster.y + dy * 520 }, 1250, {
          onStep() {
            const hit = sim.enemiesIn(caster, caster, 60).find((u) => u instanceof Champion);
            if (!hit) return false;
            sim.fx('blast', hit, 130, 0.35, RUNE);
            sim.damage(caster, hit, damage, 'magic');
            sim.buff(caster, hit, { id: 'shoulder', duration: stun, stun: true });
            return true;
          },
        });
      },
    },
    {
      name: 'Titan\'s Wake',
      description: 'Strike the earth and send a wall of stone rolling forward, dealing {damage} (+80% power) magic damage and carrying enemies back.',
      values: { damage: [160, 260, 360] },
      targeting: 'direction', range: 1150, size: 190, cooldown: [110, 95, 80], cost: [100], windup: 0.4, ai: 'burst',
      cast({ sim, caster, dx, dy, value }) {
        const damage = value('damage') + caster.stats.power * 0.8;
        sim.missile({
          look: 'wave', color: STONE, source: caster, dx, dy, range: 1150, speed: 1050, radius: 190, pierce: true,
          onHit(u) {
            sim.damage(caster, u, damage, 'magic');
            if (!u.dead) sim.knockback(u, { x: u.x - dx, y: u.y - dy }, 330);
          },
        });
      },
    },
  ],
};
