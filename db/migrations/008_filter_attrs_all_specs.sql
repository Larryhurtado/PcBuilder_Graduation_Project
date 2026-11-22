-- Amplía readmodel.component_filter_attrs con todos los atributos técnicos filtrables de GET /offers.
-- Las columnas existentes conservan su orden y nombre; las nuevas se agregan al final, así
-- CREATE OR REPLACE no rompe a quien ya lee la vista. Un valor NULL significa "dato desconocido":
-- el filtro no oculta la pieza, se muestra como "no verificable".
CREATE OR REPLACE VIEW readmodel.component_filter_attrs AS
SELECT c.id AS component_id,
       c.category,
       COALESCE(cpu_sk.name, mb_sk.name)::text AS socket,
       COALESCE(mb.ram_type, ram.ram_type)     AS ram_type,
       mb.form_factor                          AS board_form_factor,
       cs.supported_mb_form_factors            AS case_mb_form_factors,
       cs.max_gpu_length_mm,
       cs.max_cooler_height_mm,
       cooler.height_mm                        AS cooler_height_mm,
       (SELECT array_agg(sk.name::text ORDER BY sk.name)
          FROM catalog.cooler_sockets x JOIN catalog.sockets sk ON sk.id = x.socket_id
         WHERE x.cooler_id = c.id)             AS cooler_sockets,
       gpu.length_mm                           AS gpu_length_mm,
       psu.wattage_w                           AS psu_wattage_w,
       -- CPU
       cpu.cores                               AS cpu_cores,
       cpu.threads                             AS cpu_threads,
       cpu.base_clock_ghz                      AS cpu_base_clock_ghz,
       cpu.boost_clock_ghz                     AS cpu_boost_clock_ghz,
       cpu.tdp_w                               AS cpu_tdp_w,
       cpu.memory_types                        AS cpu_memory_types,
       cpu.has_integrated_graphics             AS cpu_has_integrated_graphics,
       -- Placa base
       mb.chipset                              AS board_chipset,
       mb.ram_slots                            AS board_ram_slots,
       mb.ram_max_gb                           AS board_ram_max_gb,
       mb.m2_slots                             AS board_m2_slots,
       -- RAM
       ram.capacity_gb                         AS ram_capacity_gb,
       ram.speed_mhz                           AS ram_speed_mhz,
       ram.modules_qty                         AS ram_modules_qty,
       ram.cas_latency                         AS ram_cas_latency,
       ram.form_factor                         AS ram_form_factor,
       -- GPU
       gpu.memory_gb                           AS gpu_memory_gb,
       gpu.slot_width                          AS gpu_slot_width,
       gpu.interface                           AS gpu_interface,
       gpu.tdp_w                               AS gpu_tdp_w,
       -- Fuente
       psu.efficiency_rating                   AS psu_efficiency_rating,
       psu.modular                             AS psu_modular,
       psu.form_factor                         AS psu_form_factor,
       -- Caja
       cs.form_factor                          AS case_form_factor,
       -- Disipador
       cooler.water_cooled                     AS cooler_water_cooled,
       cooler.radiator_mm                      AS cooler_radiator_mm,
       -- Almacenamiento
       st.storage_type                         AS storage_type,
       st.interface                            AS storage_interface,
       st.capacity_gb                          AS storage_capacity_gb,
       st.form_factor                          AS storage_form_factor
  FROM catalog.components c
  LEFT JOIN catalog.cpu_specs cpu         ON cpu.component_id = c.id
  LEFT JOIN catalog.sockets cpu_sk        ON cpu_sk.id = cpu.socket_id
  LEFT JOIN catalog.motherboard_specs mb  ON mb.component_id = c.id
  LEFT JOIN catalog.sockets mb_sk         ON mb_sk.id = mb.socket_id
  LEFT JOIN catalog.ram_specs ram         ON ram.component_id = c.id
  LEFT JOIN catalog.gpu_specs gpu         ON gpu.component_id = c.id
  LEFT JOIN catalog.psu_specs psu         ON psu.component_id = c.id
  LEFT JOIN catalog.case_specs cs         ON cs.component_id = c.id
  LEFT JOIN catalog.cooler_specs cooler   ON cooler.component_id = c.id
  LEFT JOIN catalog.storage_specs st      ON st.component_id = c.id
 WHERE c.status = 'active';
