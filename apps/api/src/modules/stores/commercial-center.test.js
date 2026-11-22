import { describe, expect, it, vi } from 'vitest';
import { publicStoresQuerySchema } from '@hw/contracts';
import { createStoresRepository } from './repository.js';

describe('GET /stores con commercialCenter', () => {
  it('el esquema acepta el centro comercial, recortado, y lo rechaza si es demasiado corto o largo', () => {
    expect(publicStoresQuerySchema.parse({ commercialCenter: '  C.C. Pasarela ' })).toEqual({
      commercialCenter: 'C.C. Pasarela',
      limit: 12,
    });
    expect(publicStoresQuerySchema.safeParse({ commercialCenter: 'x' }).success).toBe(false);
    expect(publicStoresQuerySchema.safeParse({ commercialCenter: 'x'.repeat(121) }).success).toBe(
      false,
    );
  });

  it('el repositorio filtra sin distinguir mayúsculas y con parámetros, junto a los demás filtros', async () => {
    const db = { query: vi.fn(async () => ({ rows: [] })) };
    await createStoresRepository(db).listVerified({
      q: 'tecno',
      city: 'Cali',
      commercialCenter: "C.C. Pasarela'; DROP TABLE stores.stores; --",
      limit: 5,
    });
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('lower(s.commercial_center) = lower($3)');
    expect(sql).not.toContain('DROP');
    expect(sql).toContain('LIMIT $4');
    expect(params).toEqual(['%tecno%', 'Cali', "C.C. Pasarela'; DROP TABLE stores.stores; --", 5]);
  });

  it('sin el filtro la consulta no cambia', async () => {
    const db = { query: vi.fn(async () => ({ rows: [] })) };
    await createStoresRepository(db).listVerified({ limit: 12 });
    expect(db.query.mock.calls[0][0]).not.toContain('commercial_center) =');
    expect(db.query.mock.calls[0][1]).toEqual([12]);
  });
});
