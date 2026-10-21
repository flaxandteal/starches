from pathlib import Path

import yaml


def define_env(env):
    brand = yaml.safe_load((Path(__file__).parent / "brand.yml").read_text())
    env.variables["product"] = brand["name"]
    env.variables["product_slug"] = brand["slug"]
    env.variables["cli"] = brand["cliName"]
    env.variables["element_prefix"] = brand["elementPrefix"]
    env.variables["event_prefix"] = brand["eventPrefix"]
    env.conf["site_name"] = f"{brand['name']} Documentation"
