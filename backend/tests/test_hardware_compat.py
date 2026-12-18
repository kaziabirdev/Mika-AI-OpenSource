import os
import sys
import unittest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from catalogs.llm_catalog import LLM_SPECS
from services.hardware_service import (
    check_model_compatibility,
    dynamic_os_headroom_gb,
    dynamic_safe_ram_budget_gb,
    evaluate_model_compatibility,
)


def _hw(usable_ram_gb, has_gpu=False, vram_gb=0.0):
    return {
        'usable_ram_gb': usable_ram_gb,
        'total_ram_gb': usable_ram_gb,
        'ram_total_gb': usable_ram_gb,
        'ram_gb': usable_ram_gb,
        'has_gpu': has_gpu,
        'vram_gb': vram_gb,
        'gpu_vram_gb': vram_gb,
    }


def _model(params_b, file_size_gb):
    return {
        'name': f'Test Model {params_b}B',
        'params_b': params_b,
        'file_size_gb': file_size_gb,
        'size_gb': file_size_gb,
        'filename': f'test-{params_b}b.gguf',
        'is_cloud': False,
        'requires_gpu': False,
        'min_vram_gb': 0,
    }


# Real-world PC profiles from the spec
PC_8GB_CPU = _hw(7.5)
PC_16GB_CPU = _hw(15.2)
PC_32GB_CPU = _hw(30.6)
PC_32GB_GPU24 = _hw(30.6, has_gpu=True, vram_gb=24.0)


class TestDynamicRamBudget(unittest.TestCase):
    def test_headroom_and_budget_formula(self):
        # <12 GB usable: max(3.0, 35%)
        self.assertEqual(dynamic_os_headroom_gb(7.5), 3.0)
        self.assertEqual(dynamic_safe_ram_budget_gb(7.5), 4.5)
        # >=12 GB usable: max(6.0, 25%)
        self.assertEqual(dynamic_os_headroom_gb(15.2), 6.0)
        self.assertEqual(dynamic_safe_ram_budget_gb(15.2), 9.2)
        self.assertEqual(dynamic_safe_ram_budget_gb(30.6), 23.0)


class TestPc8GbCpuOnly(unittest.TestCase):
    def test_1b_to_3b_compatible_7b_plus_incompatible(self):
        one_b = evaluate_model_compatibility(_model(1, 0.8), PC_8GB_CPU)
        self.assertTrue(one_b['compatible'])
        self.assertEqual(one_b['speed_badge'], 'Fast · CPU')
        self.assertEqual(one_b['estimated_ram_gb'], 2.5)
        self.assertEqual(one_b['safe_ram_budget_gb'], 4.5)

        three_b = evaluate_model_compatibility(_model(3, 2.0), PC_8GB_CPU)
        self.assertTrue(three_b['compatible'])
        self.assertEqual(three_b['estimated_ram_gb'], 4.0)

        seven_b = evaluate_model_compatibility(_model(7, 4.7), PC_8GB_CPU)
        self.assertFalse(seven_b['compatible'])
        self.assertEqual(seven_b['estimated_ram_gb'], 7.4)
        self.assertEqual(
            seven_b['incompatibility_reason'],
            'Needs ~7.4 GB RAM (safe limit: 4.5 GB on this PC)',
        )
        self.assertEqual(seven_b['lock_reason'], seven_b['incompatibility_reason'])


class TestPc16GbCpuOnly(unittest.TestCase):
    def test_up_to_8b_compatible_14b_incompatible(self):
        eight_b = evaluate_model_compatibility(_model(8, 4.9), PC_16GB_CPU)
        self.assertTrue(eight_b['compatible'])
        self.assertEqual(eight_b['speed_badge'], 'Fast · CPU')
        self.assertEqual(eight_b['estimated_ram_gb'], 7.6)
        self.assertEqual(eight_b['safe_ram_budget_gb'], 9.2)

        fourteen_b = evaluate_model_compatibility(_model(14, 9.0), PC_16GB_CPU)
        self.assertFalse(fourteen_b['compatible'])
        self.assertEqual(fourteen_b['estimated_ram_gb'], 12.8)
        self.assertEqual(
            fourteen_b['incompatibility_reason'],
            'Needs ~12.8 GB RAM (safe limit: 9.2 GB on this PC)',
        )


class TestPc32GbCpuOnly(unittest.TestCase):
    def test_small_fast_and_9b_to_16b_cpu_slower(self):
        eight_b = evaluate_model_compatibility(_model(8, 4.9), PC_32GB_CPU)
        self.assertTrue(eight_b['compatible'])
        self.assertEqual(eight_b['speed_badge'], 'Fast · CPU')

        for params_b, file_size_gb, estimated in ((9, 5.8, 8.8), (12, 7.5, 10.9), (14, 9.1, 12.9), (16, 10.4, 14.5)):
            with self.subTest(params_b=params_b):
                res = evaluate_model_compatibility(_model(params_b, file_size_gb), PC_32GB_CPU)
                self.assertTrue(res['compatible'])
                self.assertEqual(res['speed_badge'], 'CPU · Slower')
                self.assertEqual(res['estimated_ram_gb'], estimated)
                self.assertEqual(res['safe_ram_budget_gb'], 23.0)
                self.assertIsNone(res['incompatibility_reason'])

    def test_32b_and_70b_strictly_incompatible_on_cpu(self):
        for params_b, file_size_gb in ((32, 19.9), (70, 42.5), (72, 44.0)):
            with self.subTest(params_b=params_b):
                res = evaluate_model_compatibility(_model(params_b, file_size_gb), PC_32GB_CPU)
                self.assertFalse(res['compatible'])
                self.assertEqual(
                    res['incompatibility_reason'],
                    'Requires dedicated GPU or >32 GB RAM — unsafe on CPU-only PC',
                )

        res32 = evaluate_model_compatibility(_model(32, 19.9), PC_32GB_CPU)
        self.assertEqual(res32['estimated_ram_gb'], 26.4)
        self.assertGreater(res32['estimated_ram_gb'], res32['safe_ram_budget_gb'])

    def test_real_catalog_models_on_32gb_cpu(self):
        phi4 = evaluate_model_compatibility(LLM_SPECS['phi-4'], PC_32GB_CPU)
        self.assertTrue(phi4['compatible'])
        self.assertEqual(phi4['speed_badge'], 'CPU · Slower')

        self.assertTrue(evaluate_model_compatibility(LLM_SPECS['llama-3.2-1b'], PC_32GB_CPU)['compatible'])
        self.assertFalse(evaluate_model_compatibility(LLM_SPECS['qwen-2.5-32b'], PC_32GB_CPU)['compatible'])
        self.assertFalse(evaluate_model_compatibility(LLM_SPECS['llama-3.3-70b'], PC_32GB_CPU)['compatible'])
        self.assertFalse(evaluate_model_compatibility(LLM_SPECS['qwen-2.5-72b'], PC_32GB_CPU)['compatible'])


class TestPc32GbWith24GbGpu(unittest.TestCase):
    def test_14b_to_32b_compatible_70b_incompatible(self):
        fourteen_b = evaluate_model_compatibility(_model(14, 9.0), PC_32GB_GPU24)
        self.assertTrue(fourteen_b['compatible'])
        self.assertEqual(fourteen_b['speed_badge'], 'Fast · GPU')
        self.assertEqual(fourteen_b['estimated_ram_gb'], 12.8)

        big = evaluate_model_compatibility(_model(32, 19.9), PC_32GB_GPU24)
        self.assertTrue(big['compatible'])
        self.assertIn(big['speed_badge'], ('Fast · GPU', 'Hybrid · GPU+RAM'))
        self.assertEqual(big['speed_badge'], 'Hybrid · GPU+RAM')

        seventy_b = evaluate_model_compatibility(_model(70, 43.0), PC_32GB_GPU24)
        self.assertFalse(seventy_b['compatible'])
        self.assertEqual(
            seventy_b['incompatibility_reason'],
            f"Needs ~{seventy_b['estimated_ram_gb']} GB (exceeds safe GPU+RAM budget)",
        )

    def test_real_catalog_models_with_gpu(self):
        self.assertTrue(evaluate_model_compatibility(LLM_SPECS['qwen-2.5-14b'], PC_32GB_GPU24)['compatible'])
        qwen32 = evaluate_model_compatibility(LLM_SPECS['qwen-2.5-32b'], PC_32GB_GPU24)
        self.assertTrue(qwen32['compatible'])
        self.assertIn(qwen32['speed_badge'], ('Fast · GPU', 'Hybrid · GPU+RAM'))
        self.assertFalse(evaluate_model_compatibility(LLM_SPECS['llama-3.3-70b'], PC_32GB_GPU24)['compatible'])


class TestCompatibilityApiShape(unittest.TestCase):
    def test_wrapper_exposes_new_fields(self):
        compat = check_model_compatibility(_model(14, 9.1), PC_32GB_CPU)
        self.assertTrue(compat['compatible'])
        self.assertEqual(compat['speed_badge'], 'CPU · Slower')
        self.assertEqual(compat['estimated_ram_gb'], 12.9)
        self.assertEqual(compat['safe_ram_budget_gb'], 23.0)
        self.assertIsNone(compat['incompatibility_reason'])
        self.assertTrue(compat['is_supported'])

    def test_cloud_models_always_compatible(self):
        res = evaluate_model_compatibility({'is_cloud': True, 'name': 'Cloud'}, PC_8GB_CPU)
        self.assertTrue(res['compatible'])
        self.assertEqual(res['runs_on'], 'cloud')

    def test_mandatory_router_stays_usable_on_8gb(self):
        res = evaluate_model_compatibility(LLM_SPECS['gemma-4-e2b-router'], PC_8GB_CPU)
        self.assertTrue(res['compatible'])

    def test_non_llm_gpu_requirement_unchanged_on_cpu(self):
        flux = {
            'type': 'flux', 'requires_gpu': True, 'min_vram_gb': 12.0,
            'min_ram_gb': 16.0, 'is_cloud': False,
        }
        res = evaluate_model_compatibility(flux, PC_32GB_CPU)
        self.assertFalse(res['compatible'])
        self.assertEqual(res['lock_reason'], 'Requires dedicated GPU (CUDA/MPS)')


if __name__ == '__main__':
    unittest.main()
