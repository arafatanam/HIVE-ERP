// Starting data: P1, P2 and the package list come from HIVE's BoQ_format.xlsx; the rest is demonstration data.
export const SEED = {
 "version": 1,
 "settings": {
  "company": "HIVE Interiors",
  "email": "info@hiveinteriors.com.bd",
  "phone": "+880 1341 66 66 77",
  "address": "House 24/A, Road 1, Gulshan-1, Dhaka-1212",
  "vat": 10,
  "prefix": "HQ"
 },
 "categories": [
  {
   "id": "cgyp",
   "name": "Gypsum and drywall",
   "prefix": "GYP",
   "next": 2
  },
  {
   "id": "cmtf",
   "name": "Metal framing",
   "prefix": "MTF",
   "next": 3
  },
  {
   "id": "cins",
   "name": "Insulation and acoustics",
   "prefix": "INS",
   "next": 3
  },
  {
   "id": "csea",
   "name": "Sealants and adhesives",
   "prefix": "SEA",
   "next": 2
  },
  {
   "id": "ctim",
   "name": "Timber and wood",
   "prefix": "TIM",
   "next": 2
  },
  {
   "id": "cbrd",
   "name": "Boards and panels",
   "prefix": "BRD",
   "next": 1
  },
  {
   "id": "chdw",
   "name": "Hardware and fixings",
   "prefix": "HDW",
   "next": 2
  },
  {
   "id": "cpnt",
   "name": "Paint and coatings",
   "prefix": "PNT",
   "next": 1
  },
  {
   "id": "ctil",
   "name": "Tiles and stone",
   "prefix": "TIL",
   "next": 1
  },
  {
   "id": "cflr",
   "name": "Flooring",
   "prefix": "FLR",
   "next": 1
  },
  {
   "id": "ccel",
   "name": "Ceiling systems",
   "prefix": "CEL",
   "next": 1
  },
  {
   "id": "cgls",
   "name": "Glass and glazing",
   "prefix": "GLS",
   "next": 1
  },
  {
   "id": "calu",
   "name": "Aluminium and metal works",
   "prefix": "ALU",
   "next": 1
  },
  {
   "id": "cdor",
   "name": "Doors and ironmongery",
   "prefix": "DOR",
   "next": 1
  },
  {
   "id": "cwal",
   "name": "Wall finishes",
   "prefix": "WAL",
   "next": 1
  },
  {
   "id": "ccrp",
   "name": "Carpet",
   "prefix": "CRP",
   "next": 1
  },
  {
   "id": "cfab",
   "name": "Fabric and upholstery",
   "prefix": "FAB",
   "next": 1
  },
  {
   "id": "cciv",
   "name": "Civil and masonry",
   "prefix": "CIV",
   "next": 1
  },
  {
   "id": "cele",
   "name": "Electrical",
   "prefix": "ELE",
   "next": 1
  },
  {
   "id": "clgt",
   "name": "Light fixtures",
   "prefix": "LGT",
   "next": 1
  },
  {
   "id": "cplb",
   "name": "Plumbing and sanitary",
   "prefix": "PLB",
   "next": 1
  },
  {
   "id": "chvc",
   "name": "HVAC",
   "prefix": "HVC",
   "next": 1
  },
  {
   "id": "cfir",
   "name": "Fire safety",
   "prefix": "FIR",
   "next": 1
  },
  {
   "id": "clvs",
   "name": "Low voltage and IT",
   "prefix": "LVS",
   "next": 1
  },
  {
   "id": "csgn",
   "name": "Signage",
   "prefix": "SGN",
   "next": 1
  },
  {
   "id": "ccon",
   "name": "Consumables",
   "prefix": "CON",
   "next": 1
  }
 ],
 "materials": [
  {
   "id": "mmtf001",
   "code": "MTF-001",
   "name": "C stud",
   "catId": "cmtf",
   "unitId": "u_pcs",
   "history": [
    {
     "date": "2026-11-01",
     "price": 380
    }
   ]
  },
  {
   "id": "mmtf002",
   "code": "MTF-002",
   "name": "U stud",
   "catId": "cmtf",
   "unitId": "u_pcs",
   "history": [
    {
     "date": "2026-11-01",
     "price": 360
    }
   ]
  },
  {
   "id": "mgyp001",
   "code": "GYP-001",
   "name": "Gypsum board (Elephant Brand)",
   "catId": "cgyp",
   "unitId": "u_pcs",
   "history": [
    {
     "date": "2026-11-01",
     "price": 1560
    }
   ]
  },
  {
   "id": "mhdw001",
   "code": "HDW-001",
   "name": "Board screw",
   "catId": "chdw",
   "unitId": "u_nos",
   "history": [
    {
     "date": "2026-11-01",
     "price": 10
    }
   ]
  },
  {
   "id": "mins001",
   "code": "INS-001",
   "name": "50mm thick rock wool",
   "catId": "cins",
   "unitId": "u_sft",
   "history": [
    {
     "date": "2026-11-01",
     "price": 50
    }
   ]
  },
  {
   "id": "mins002",
   "code": "INS-002",
   "name": "3mm to 4mm sound deadening member",
   "catId": "cins",
   "unitId": "u_sft",
   "history": [
    {
     "date": "2026-11-01",
     "price": 20
    }
   ]
  },
  {
   "id": "msea001",
   "code": "SEA-001",
   "name": "Acoustic sealant",
   "catId": "csea",
   "unitId": "u_sft",
   "history": [
    {
     "date": "2026-11-01",
     "price": 48
    }
   ]
  },
  {
   "id": "mtim001",
   "code": "TIM-001",
   "name": "Garjon wood 2\" x 1\"",
   "catId": "ctim",
   "unitId": "u_cft",
   "history": [
    {
     "date": "2026-11-01",
     "price": 2500
    }
   ]
  }
 ],
 "analyses": [
  {
   "id": "a_p1",
   "code": "P1",
   "title": "Partition P1",
   "basis": 100,
   "unitId": "u_sft",
   "desc": "100MM THICK GYPSUM BOARD FULL HEIGHT PARTITION WITHOUT FINISH - GI FRAMEWORK (PF70 / DW-35)\nGI Framework \nTo be formed of 48mm C stud (0.5mm thick having one flange of 34mm and another flange of 36mm made of GI Steel). Studs are placed at 600mm centre to centre in 50mm floor and ceiling channel (0.5mm thick have equal flanges of 32mm made of GI steel). Floor channel to be wrapped with 70µ Self Adhesive LDPE moisture barrier film to further improve corrosion resistance performance. Floor and ceiling channel are anchored to the true floor and true ceiling slab using suitable anchor fasteners at 600mm c/c in zigzag manner. Stud & floor channel  are crimped together by using crimping tool. 48mm noggin channel (0.5mm thick having two flanges of 40mm each) has to be provided at the horizontal joints of the two boards screw fixed to the studs using metal to metal flat head screws. To have extra GI bracing wherever required as per details. Also to have an additional 19mm thick ply supports / Rigid salwood frames (wherever required) as spacer at the false ceiling level and as sub frames for doors and glazed openings as per details or as per architects instruction.",
   "materials": [
    {
     "matId": "mmtf001",
     "qty": 6,
     "unitId": "u_pcs"
    },
    {
     "matId": "mmtf002",
     "qty": 6,
     "unitId": "u_pcs"
    },
    {
     "matId": "mgyp001",
     "qty": 14,
     "unitId": "u_pcs"
    },
    {
     "matId": "mhdw001",
     "qty": 100,
     "unitId": "u_nos"
    },
    {
     "matId": "mins001",
     "qty": 100,
     "unitId": "u_sft"
    },
    {
     "matId": "msea001",
     "qty": 100,
     "unitId": "u_sft"
    },
    {
     "matId": "mtim001",
     "qty": 1,
     "unitId": "u_cft"
    }
   ],
   "labor": [
    {
     "name": "Carrying and lifting charges",
     "qty": 100,
     "unitId": "u_sft",
     "price": 5
    },
    {
     "name": "Labor charges",
     "qty": 100,
     "unitId": "u_sft",
     "price": 50
    }
   ]
  },
  {
   "id": "a_p2",
   "code": "P2",
   "title": "Partition P2",
   "basis": 100,
   "unitId": "u_sft",
   "desc": "162MM THICK GYPSUM BOARD FULL HEIGHT PARTITION WITHOUT FINISH - GI FRAMEWORK (PF80 / DW-45)\n2 Layer of GI Framework \nTo be formed of 2 layer of 48mm C stud (0.5mm thick having one flange of 34mm and another flange of 36mm made of GI Steel). Studs are placed at 600mm centre to centre in 50mm floor and ceiling channel (0.5mm thick have equal flanges of 32mm made of GI steel). Floor channel to be wrapped with 70µ Self Adhesive LDPE moisture barrier film to further improve corrosion resistance performance. Floor and ceiling channel are anchored to the true floor and true ceiling slab using suitable anchor fasteners at 600mm c/c in zigzag manner. Stud & floor channel  are crimped together by using crimping tool. 48mm noggin channel (0.5mm thick having two flanges of 40mm each) has to be provided at the horizontal joints of the two boards screw fixed to the studs using metal to metal flat head screws. To have extra GI bracing wherever required as per details. Also to have an additional 19mm thick ply supports / Rigid salwood frames (wherever required) as spacer at the false ceiling level and as sub frames for doors and glazed openings as per details or as per architects instruction. To have 10mm air gap in between the framework with necessary support as per details.",
   "materials": [
    {
     "matId": "mmtf001",
     "qty": 12,
     "unitId": "u_pcs"
    },
    {
     "matId": "mmtf002",
     "qty": 12,
     "unitId": "u_pcs"
    },
    {
     "matId": "mgyp001",
     "qty": 14,
     "unitId": "u_pcs"
    },
    {
     "matId": "mhdw001",
     "qty": 150,
     "unitId": "u_nos"
    },
    {
     "matId": "msea001",
     "qty": 100,
     "unitId": "u_sft"
    },
    {
     "matId": "mins001",
     "qty": 200,
     "unitId": "u_sft"
    },
    {
     "matId": "mins002",
     "qty": 100,
     "unitId": "u_sft"
    },
    {
     "matId": "mtim001",
     "qty": 1,
     "unitId": "u_cft"
    }
   ],
   "labor": [
    {
     "name": "Carrying and lifting charges",
     "qty": 100,
     "unitId": "u_sft",
     "price": 20
    },
    {
     "name": "Labor charges",
     "qty": 100,
     "unitId": "u_sft",
     "price": 150
    }
   ]
  }
 ],
 "packages": [
  {
   "id": "k01",
   "name": "CIVIL & INTERIOR WORKS"
  },
  {
   "id": "k02",
   "name": "ELECTRICAL"
  },
  {
   "id": "k03",
   "name": "LIGHT FIXTURES"
  },
  {
   "id": "k04",
   "name": "CHILLED WATER WORKS HIGH SIDE"
  },
  {
   "id": "k05",
   "name": "VRF SYSTEM"
  },
  {
   "id": "k06",
   "name": "CHILLED WATER WORKS LOW SIDE"
  },
  {
   "id": "k07",
   "name": "HVAC LOW SIDE"
  },
  {
   "id": "k08",
   "name": "FIRE ALARM SYSTEM"
  },
  {
   "id": "k09",
   "name": "PUBLIC ADDRESS SYSTEM"
  },
  {
   "id": "k10",
   "name": "SIGNAGE"
  },
  {
   "id": "k11",
   "name": "FIRE EXTINGUISHER"
  },
  {
   "id": "k12",
   "name": "SPRINKLER SYSTEM"
  },
  {
   "id": "k13",
   "name": "WATER LEAK DETECTION"
  },
  {
   "id": "k14",
   "name": "RODENT REPELLENT SYSTEM"
  },
  {
   "id": "k15",
   "name": "NOVEC SYSTEM"
  },
  {
   "id": "k16",
   "name": "ACCESS CONTROL SYSTEM"
  },
  {
   "id": "k17",
   "name": "CCTV"
  },
  {
   "id": "k18",
   "name": "UPS"
  },
  {
   "id": "k19",
   "name": "NETWORKING"
  },
  {
   "id": "k20",
   "name": "WATER SUPPLY & SANITARY WORKS"
  },
  {
   "id": "k21",
   "name": "CARPET"
  }
 ],
 "projects": []
};

/* ---------- Demonstration data ---------- */
const BY = ['Tanvir Hasan', 'Nusrat Jahan', 'Rakib Hossain'];
// Ziyad Karim is the owner: the only one besides the developers who manages PINs and access.
SEED.staff = [
  { id: 'st_owner', code: 'HQ-001', name: 'Ziyad Karim', pin: '000000', access: 'owner' },
  ...BY.map((name, i) => ({ id: 'st' + (i + 1), code: `HQ-00${i + 2}`, name, pin: String(i + 1).repeat(6), access: i < 2 ? 'proc' : 'mgmt' }))
];
const CAT = Object.fromEntries(SEED.categories.map(c => [c.prefix, c.id]));
const mid = code => 'm' + code.replace('-', '').toLowerCase();
// A number is one price from 1 Aug 2026; an array is [date, price, staff index] entries.
const H = v => (Array.isArray(v) ? v : [['2026-08-01', v, 0]]).map(([date, price, b]) => ({ date, price, by: BY[b] }));
[
  ['MTF-001', 'C stud', 'u_pcs', [['2026-08-01', 340, 0], ['2026-09-20', 360, 1], ['2026-11-01', 380, 1]]],
  ['MTF-002', 'U stud', 'u_pcs', [['2026-08-01', 330, 0], ['2026-09-20', 345, 1], ['2026-11-01', 360, 1]]],
  ['GYP-001', 'Gypsum board (Elephant Brand)', 'u_pcs', [['2026-08-01', 1480, 0], ['2026-11-01', 1560, 2]]],
  ['HDW-001', 'Board screw', 'u_nos', 10],
  ['INS-001', '50mm thick rock wool', 'u_sft', [['2026-08-01', 46, 0], ['2026-10-10', 50, 2]]],
  ['INS-002', '3mm to 4mm sound deadening member', 'u_sft', 20],
  ['SEA-001', 'Acoustic sealant', 'u_sft', 48],
  ['TIM-001', 'Garjon wood 2" x 1"', 'u_cft', [['2026-08-01', 2650, 0], ['2026-10-01', 2500, 1]]],
  ['GYP-002', 'Moisture-resistant gypsum board, 12.5mm', 'u_pcs', 1980],
  ['GYP-003', 'Jointing compound, 20 kg', 'u_bag', 1450],
  ['GYP-004', 'Paper joint tape, 75 m', 'u_roll', 180],
  ['MTF-003', 'GI main channel, 3.6 m', 'u_pcs', 420],
  ['MTF-004', 'GI furring channel, 3.6 m', 'u_pcs', 310],
  ['MTF-005', 'GI wall angle, 3 m', 'u_pcs', 150],
  ['HDW-002', 'Anchor fastener, 8mm', 'u_nos', 18],
  ['HDW-003', 'Suspension rod with hanger clip', 'u_nos', 65],
  ['HDW-004', 'Wood screw 1.5", box of 200', 'u_box', 450],
  ['CEL-001', 'Mineral fibre ceiling tile, 600 x 600mm', 'u_pcs', 210],
  ['CEL-002', 'T-grid main tee, 3.6 m', 'u_pcs', 290],
  ['CEL-003', 'T-grid cross tee, 1.2 m', 'u_pcs', 95],
  ['PNT-001', 'Wall putty', 'u_kg', 70],
  ['PNT-002', 'Interior emulsion, washable', 'u_l', [['2026-08-01', 640, 0], ['2026-10-20', 680, 1]]],
  ['PNT-003', 'Interior sealer primer', 'u_l', 420],
  ['PNT-004', 'Synthetic enamel', 'u_l', 750],
  ['TIL-001', 'Homogeneous floor tile, 600 x 600mm', 'u_sft', [['2026-08-01', 175, 0], ['2026-11-10', 165, 2]]],
  ['TIL-002', 'Ceramic wall tile, 300 x 600mm', 'u_sft', 120],
  ['TIL-003', 'Tile adhesive, 20 kg', 'u_bag', 950],
  ['TIL-004', 'Tile grout', 'u_kg', 160],
  ['CIV-001', 'Portland composite cement, 50 kg', 'u_bag', [['2026-08-01', 540, 0], ['2026-10-15', 560, 2], ['2026-12-15', 575, 2]]],
  ['CIV-002', 'Sylhet sand, coarse', 'u_cft', 60],
  ['FLR-001', 'Laminated wooden flooring, 8mm', 'u_sft', 210],
  ['FLR-002', 'Foam underlay, 2mm', 'u_sft', 12],
  ['FLR-003', 'PVC skirting, 60mm', 'u_rft', 85],
  ['CRP-001', 'Carpet tile, 500 x 500mm', 'u_sft', 260],
  ['BRD-001', "Commercial plywood 18mm, 8' x 4'", 'u_sheet', [['2026-08-01', 3050, 0], ['2026-10-25', 3200, 1]]],
  ['BRD-002', "Decorative laminate 1mm, 8' x 4'", 'u_sheet', 1800],
  ['BRD-003', "MDF board 18mm, 8' x 4'", 'u_sheet', 2900],
  ['SEA-002', 'Contact adhesive', 'u_l', 520],
  ['SEA-003', 'Silicone sealant, 300 ml', 'u_pcs', 380],
  ['GLS-001', 'Clear toughened glass, 12mm', 'u_sft', [['2026-08-01', 490, 0], ['2026-11-05', 520, 2]]],
  ['GLS-002', 'Patch fitting set, top and bottom', 'u_set', 9500],
  ['GLS-003', 'Frosted vinyl film', 'u_sft', 45],
  ['ALU-001', 'Aluminium U-channel for 12mm glass', 'u_rft', 120],
  ['DOR-001', "Flush door shutter 35mm, 7' x 3'", 'u_pcs', 6800],
  ['DOR-002', 'Mortise lock set with lever handle', 'u_set', 3500],
  ['DOR-003', 'Stainless steel butt hinge, 4"', 'u_pair', 280],
  ['DOR-004', 'Hydraulic door closer', 'u_nos', 2800],
  ['DOR-005', 'Teak door frame, 5" x 2.5"', 'u_rft', 520],
  ['WAL-001', 'Vinyl wallcovering, 10 m roll', 'u_roll', 3200],
  ['LGT-001', 'LED panel light, 600 x 600mm, 40W', 'u_nos', [['2026-08-01', 2400, 0], ['2026-10-05', 2200, 1]]],
  ['LGT-002', 'LED downlight, 12W', 'u_nos', 650],
  ['ELE-001', 'Modular switch and socket outlet', 'u_nos', 450],
  ['ELE-002', 'Copper cable 2.5 rm, 100 m coil', 'u_coil', [['2026-08-01', 5800, 0], ['2026-10-01', 6200, 2], ['2026-12-01', 6450, 2]]],
  ['CON-001', 'Masking tape', 'u_roll', 60],
  ['CON-002', 'Sandpaper', 'u_pcs', 15]
].forEach(([code, name, unitId, h]) => {
  const ex = SEED.materials.find(m => m.code === code);
  if (ex) ex.history = H(h);
  else SEED.materials.push({ id: mid(code), code, name, catId: CAT[code.slice(0, 3)], unitId, history: H(h) });
});
SEED.categories.forEach(c => { c.next = 1 + Math.max(0, ...SEED.materials.filter(m => m.catId === c.id).map(m => +m.code.split('-')[1])); });

const L = (name, qty, unitId, price) => ({ name, qty, unitId, price });
[
  ['C1', 'Gypsum board false ceiling', 100, 'u_sft', '12.5MM GYPSUM BOARD FLUSH FALSE CEILING ON GI SUSPENSION SYSTEM\nGI main channels at 1200mm c/c suspended from the true ceiling slab with threaded rods and anchor fasteners. GI furring channels at 400mm c/c clipped to the main channels, with GI wall angles along the perimeter. 12.5mm gypsum board screw fixed to the furring channels, joints taped and finished with jointing compound to a smooth, paint-ready surface. Rate includes cut-outs for light fixtures and diffusers.',
    [['GYP-001', 3.5], ['MTF-003', 3], ['MTF-004', 9], ['MTF-005', 4], ['HDW-002', 25], ['HDW-003', 25], ['HDW-001', 120], ['GYP-003', 0.3], ['GYP-004', 0.5]], [L('Carrying and lifting charges', 100, 'u_sft', 5), L('Labor charges', 100, 'u_sft', 45)]],
  ['C2', 'Mineral fibre tile ceiling', 100, 'u_sft', '600 X 600MM MINERAL FIBRE TILE CEILING ON EXPOSED T-GRID\nExposed T-grid system of main tees at 1200mm c/c and cross tees at 600mm c/c, suspended from the true ceiling slab with threaded rods and anchor fasteners, with wall angles along the perimeter. 600 x 600mm mineral fibre tiles laid in the grid, true to level, with cut tiles at edges.',
    [['CEL-001', 26], ['CEL-002', 3], ['CEL-003', 18], ['MTF-005', 4], ['HDW-003', 15], ['HDW-002', 15]], [L('Carrying and lifting charges', 100, 'u_sft', 3), L('Labor charges', 100, 'u_sft', 30)]],
  ['F1', 'Homogeneous tile flooring', 100, 'u_sft', '600 X 600MM HOMOGENEOUS TILE FLOORING\nHomogeneous floor tiles laid on a cement-sand screed bed with tile adhesive, joints of 2mm filled with matching grout. Surface to be true to level, with cut tiles at edges and around openings, cleaned and protected until handover.',
    [['TIL-001', 105], ['TIL-003', 2], ['TIL-004', 3], ['CIV-001', 1], ['CIV-002', 4]], [L('Carrying and lifting charges', 100, 'u_sft', 4), L('Labor charges', 100, 'u_sft', 40)]],
  ['F2', 'Laminated wooden flooring', 100, 'u_sft', '8MM LAMINATED WOODEN FLOORING WITH UNDERLAY\nClick-lock laminated wooden flooring laid floating on 2mm foam underlay over a level sub-floor, with expansion gaps at walls concealed by 60mm PVC skirting.',
    [['FLR-001', 108], ['FLR-002', 105], ['FLR-003', 40]], [L('Labor charges', 100, 'u_sft', 25)]],
  ['W1', 'Wall painting, plastic emulsion', 100, 'u_sft', 'PLASTIC EMULSION PAINT ON WALLS\nSurface preparation, two coats of wall putty sanded smooth, one coat of sealer primer and three coats of washable interior emulsion of approved colour, to an even, uniform finish.',
    [['PNT-001', 8], ['PNT-003', 1], ['PNT-002', 2.5], ['CON-002', 6], ['CON-001', 1]], [L('Labor charges', 100, 'u_sft', 12)]],
  ['W2', 'Ceramic wall tiling', 100, 'u_sft', '300 X 600MM CERAMIC WALL TILES\nCeramic wall tiles fixed with tile adhesive on prepared plaster, joints of 2mm filled with matching grout, with cut tiles at edges and around fittings.',
    [['TIL-002', 105], ['TIL-003', 2], ['TIL-004', 2]], [L('Labor charges', 100, 'u_sft', 45)]],
  ['G1', 'Toughened glass partition', 100, 'u_sft', '12MM CLEAR TOUGHENED GLASS PARTITION WITH PATCH FITTINGS\nFrameless 12mm clear toughened glass partition set in aluminium U-channels at floor and ceiling, with top and bottom patch fittings for glass doors, silicone-sealed joints and a frosted vinyl manifestation band.',
    [['GLS-001', 100], ['GLS-002', 2], ['ALU-001', 30], ['SEA-003', 2], ['GLS-003', 20]], [L('Carrying and lifting charges', 100, 'u_sft', 8), L('Installation charges', 100, 'u_sft', 60)]],
  ['D1', 'Flush door with frame', 1, 'u_nos', "FLUSH DOOR, 7' X 3', WITH TEAK FRAME AND IRONMONGERY\n35mm flush door shutter hung on a 5\" x 2.5\" Chittagong teak frame with three pairs of stainless steel butt hinges, mortise lock set with lever handle and hydraulic door closer. Frame finished in synthetic enamel.",
    [['DOR-001', 1], ['DOR-005', 17], ['DOR-002', 1], ['DOR-003', 3], ['DOR-004', 1], ['PNT-004', 1]], [L('Fixing and finishing', 1, 'u_nos', 3500)]],
  ['J1', 'Laminated wall panelling', 100, 'u_sft', '18MM PLYWOOD WALL PANELLING WITH DECORATIVE LAMINATE\n18mm commercial plywood panels on a garjon wood grid fixed to the wall, faced with 1mm decorative laminate of approved shade, with edges and joints neatly finished.',
    [['BRD-001', 3.5], ['BRD-002', 3.5], ['SEA-002', 2], ['TIM-001', 1.5], ['HDW-004', 1]], [L('Carrying and lifting charges', 100, 'u_sft', 5), L('Labor charges', 100, 'u_sft', 90)]]
].forEach(([code, title, basis, unitId, desc, mats, labor]) => SEED.analyses.push({
  id: 'a_' + code.toLowerCase(), code, title, basis, unitId, desc, labor,
  materials: mats.map(([c, qty]) => ({ matId: mid(c), qty, unitId: SEED.materials.find(m => m.id === mid(c)).unitId }))
}));

// Projects. [analysis code, qty] pulls in an analysis; an object is a custom item with its own rate.
const X = (code, desc, unitId, qty, rate) => ({ code, desc, unitId, qty, rate });
export const SEED_PROJECTS = [
  { no: 'HQ-2026-001', name: 'Corporate Office, Level 7', client: 'Meridian Capital Ltd.', site: 'Gulshan Avenue, Dhaka', date: '2026-09-14', lockedAt: '2026-09-21T11:30:00',
    sections: [
      { pkg: 'k01', lines: [['P1', 1850], ['P2', 420], ['C1', 3200], ['F2', 2400], ['W1', 6800], ['D1', 14], ['G1', 380]] },
      { pkg: 'k02', remarks: 'Excludes DB upgrade', lines: [X('E1', 'Point wiring for light and power with 2.5 rm copper cable in concealed PVC conduit, complete with switches and sockets.', 'u_nos', 140, 1850), X('E2', 'Supply and installation of distribution board with MCBs, complete.', 'u_set', 2, 38000)] },
      { pkg: 'k03', lines: [X('L1', 'Supply and installation of LED panel light, 600 x 600mm, 40W.', 'u_nos', 64, 2850), X('L2', 'Supply and installation of LED downlight, 12W.', 'u_nos', 48, 950)] }
    ] },
  { no: 'HQ-2026-002', name: 'Branch Fit-out, Uttara', client: 'Crescent Bank PLC', site: 'Sector 7, Uttara, Dhaka', date: '2026-10-20', lockedAt: '2026-10-27T16:05:00',
    sections: [
      { pkg: 'k01', lines: [['P1', 960], ['C2', 2800], ['F1', 2900], ['W1', 5200], ['D1', 6], ['G1', 210]] },
      { pkg: 'k10', lines: [X('S1', 'Illuminated fascia sign, aluminium composite panel with acrylic letters, as per approved drawing.', 'u_ls', 1, 185000)] }
    ] },
  { no: 'HQ-2026-003', name: 'Flagship Showroom, Banani', client: 'Lumen Retail Ltd.', site: 'Road 11, Banani, Dhaka', date: '2026-10-05',
    sections: [
      { pkg: 'k01', lines: [['G1', 520], ['F1', 2600], ['C2', 2400], ['W1', 4200], ['J1', 650]] },
      { pkg: 'k03', lines: [X('L1', 'Supply and installation of LED downlight, 12W, warm white.', 'u_nos', 120, 950)] }
    ] },
  { no: 'HQ-2026-004', name: 'Residence Interior, Baridhara', client: 'Private client', site: 'Baridhara, Dhaka', date: '2026-11-10',
    sections: [
      { pkg: 'k01', lines: [['F2', 1600], ['W1', 9200], ['W2', 640], ['C1', 1400], ['D1', 9], ['J1', 420]] }
    ] }
];
