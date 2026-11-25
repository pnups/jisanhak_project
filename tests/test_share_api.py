"""Dietary metadata and public pickup proposals; no external data writes."""
import unittest,tempfile,sys
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
import server

class SharingFeatures(unittest.TestCase):
 def setUp(self): self.c=TestClient(server.app)
 def test_dietary_metadata_for_all_twelve(self):
  foods=self.c.get('/api/foods').json();self.assertEqual(len(foods),12)
  for f in foods:
   d=f['dietary'];self.assertEqual(d['basis'],'typical_recipe_not_certified')
   self.assertIn(d['vegan'],['no','check']);self.assertIn(d['alcohol'],['contains','check'])
   self.assertIsInstance(d['allergens_present'],list);self.assertIsInstance(d['allergens_check'],list);self.assertTrue(d['sources'])
  makgeolli=next(f for f in foods if f['id']=='sanseong-makgeolli')
  self.assertIn('wheat',makgeolli['dietary']['allergens_present']);self.assertIn('wheat',makgeolli['contains']);self.assertEqual(makgeolli['dietary']['alcohol'],'contains')
 def test_pickup_candidates_cover_requested_types(self):
  r=self.c.get('/api/pickups');self.assertEqual(r.status_code,200)
  rows=r.json()['locations'];self.assertEqual(len(rows),9)
  self.assertEqual({p['category'] for p in rows},{'airport','bus_terminal','ferry_terminal','public_office','metro'})
  for p in rows:
   self.assertEqual(p['status'],'candidate');self.assertIsNone(p['hours']);self.assertIsNone(p['collection_detail'])
   self.assertTrue(34.8<p['latitude']<35.5);self.assertTrue(128.7<p['longitude']<129.5)
   self.assertEqual(set(p['name']),{'ko','en','zh','ja'});self.assertTrue(p['source_url'].startswith('https://'));self.assertTrue(p['coordinate_source_url'].startswith('https://'))
 def test_missing_map_data_does_not_crash_health(self):
  with tempfile.TemporaryDirectory() as folder,patch.object(server,'ROOT',Path(folder)):
   r=self.c.get('/api/pickups');self.assertEqual(r.status_code,503);self.assertEqual(r.json()['detail'],'PICKUP_LOCATIONS_UNAVAILABLE')
  self.assertEqual(self.c.get('/api/health').status_code,200)
 def test_self_hosted_scripts_and_map_tile_policy(self):
  r=self.c.get('/');self.assertEqual(r.status_code,200)
  self.assertIn('https://tile.openstreetmap.org',r.headers['content-security-policy'])
  for file in ['shop-search.js','dietary.js','table-image.js','pickup-map.js','vendor/leaflet/leaflet.js','vendor/leaflet/leaflet.css']:
   self.assertEqual(self.c.get('/static/'+file).status_code,200)
  self.assertIn('20261126-v6',r.text)

if __name__=='__main__':unittest.main()
