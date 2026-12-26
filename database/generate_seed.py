"""Generates seed.sql with messy, realistic e-commerce data. Usage: python generate_seed.py"""
import random
from datetime import date, timedelta

random.seed(42)
REGIONS = ["North", "South", "East", "West", None]   # None => NULL region
CATS = {"Electronics": (40, 400), "Home": (10, 120), "Apparel": (15, 90), "Beauty": (8, 60)}
out = []
q = lambda s: "NULL" if s is None else "'" + str(s).replace("'", "''") + "'"

# Products
products = []
for i, (cat, (lo, hi)) in enumerate(CATS.items()):
    for j in range(1, 6):
        products.append((len(products) + 1, f"{cat} Item {j}", cat, round(random.uniform(lo, hi), 2)))
for p in products:
    out.append(f"INSERT INTO products VALUES ({p[0]},{q(p[1])},{q(p[2])},{p[3]});")

# Customers (with ~5% duplicates differing only in email case, and some NULL emails)
customers, start = [], date(2025, 1, 1)
for i in range(1, 401):
    email = f"user{i}@example.com"
    if random.random() < 0.03: email = None
    customers.append((i, email, f"Customer {i}", random.choice(REGIONS), start + timedelta(days=random.randint(0, 540))))
for k in range(20):  # duplicate accounts
    src = random.choice(customers[:400])
    if src[1]:
        customers.append((len(customers) + 1, src[1].upper(), src[2], src[3], src[4] + timedelta(days=30)))
for c in customers:
    out.append(f"INSERT INTO customers VALUES ({c[0]},{q(c[1])},{q(c[2])},{q(c[3])},{q(c[4])});")

# Orders, items, refunds across ~18 months with growth trend
oid = iid = rid = 0
for d in range(570):
    day = date(2025, 1, 1) + timedelta(days=d)
    n_orders = max(1, int(random.gauss(8 + d / 40, 3)))
    for _ in range(n_orders):
        cust = random.choice(customers)
        if cust[4] > day: continue
        oid += 1
        status = random.choices(["completed", "cancelled", "pending"], [0.86, 0.09, 0.05])[0]
        out.append(f"INSERT INTO orders VALUES ({oid},{cust[0]},{q(day)},{q(status)});")
        total = 0
        for _ in range(random.randint(1, 4)):
            p = random.choice(products); qty = random.randint(1, 3); iid += 1
            total += qty * p[3]
            out.append(f"INSERT INTO order_items VALUES ({iid},{oid},{p[0]},{qty},{p[3]});")
        if status == "completed" and random.random() < 0.07:
            rid += 1
            amt = round(total * random.choice([1, 1, 0.5]), 2)
            out.append(f"INSERT INTO refunds VALUES ({rid},{oid},{q(day + timedelta(days=random.randint(2, 20)))},{amt});")

open("seed.sql", "w").write("\n".join(out) + "\n")
print(f"seed.sql written: {len(customers)} customers, {oid} orders, {iid} items, {rid} refunds")
