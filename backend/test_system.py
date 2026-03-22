"""
系统测试脚本
测试所有核心功能模块
"""

import sys
import os
sys.path.append(os.path.dirname(__file__))

from modules.data_processor import DataProcessor
from modules.attack_detector import AttackDetector
from modules.risk_assessor import RiskAssessor
from modules.situation_analyzer import SituationAnalyzer
import pandas as pd

def test_data_processor():
    """测试数据处理模块"""
    print("=" * 50)
    print("测试数据处理模块")
    print("=" * 50)
    
    processor = DataProcessor()
    
    print("\n1. 生成示例数据...")
    df = processor.generate_sample_logs(100)
    print(f"   ✓ 成功生成 {len(df)} 条日志数据")
    print(f"   - 攻击类型分布: {df['label'].value_counts().to_dict()}")
    
    print("\n2. 数据清洗...")
    cleaned_df = processor.clean_data(df)
    print(f"   ✓ 清洗后数据量: {len(cleaned_df)} 条")
    
    print("\n3. 特征提取...")
    features = processor.extract_features(cleaned_df)
    print(f"   ✓ 提取特征数量: {features.shape[1]} 个")
    print(f"   - 特征列表: {list(features.columns)}")
    
    return df, features

def test_attack_detector(df, features):
    """测试攻击检测模块"""
    print("\n" + "=" * 50)
    print("测试攻击检测模块")
    print("=" * 50)
    
    detector = AttackDetector()
    labels = df['label']
    
    print("\n1. 训练 XGBoost 模型...")
    result = detector.train_classification_model(features, labels, 'xgboost')
    print(f"   ✓ 模型训练完成")
    print(f"   - 准确率: {result['accuracy']:.4f}")
    
    print("\n2. 训练 Random Forest 模型...")
    result_rf = detector.train_classification_model(features, labels, 'random_forest')
    print(f"   ✓ 模型训练完成")
    print(f"   - 准确率: {result_rf['accuracy']:.4f}")
    
    print("\n3. 异常检测...")
    anomaly_result = detector.train_anomaly_detector(features)
    print(f"   ✓ 异常检测完成")
    print(f"   - 异常数量: {anomaly_result['anomaly_count']}")
    print(f"   - 正常数量: {anomaly_result['normal_count']}")
    print(f"   - 异常比例: {anomaly_result['anomaly_ratio']:.2%}")
    
    print("\n4. 预测测试...")
    predictions, probabilities = detector.predict(features[:10], 'xgboost')
    print(f"   ✓ 预测完成")
    print(f"   - 预测结果: {predictions[:5]}")
    
    print("\n5. 特征重要性...")
    feature_names = list(features.columns)
    importance = detector.get_feature_importance(feature_names, 'xgboost')
    print(f"   ✓ 特征重要性分析完成")
    print(f"   - Top 3 特征:")
    for i, item in enumerate(importance[:3], 1):
        print(f"     {i}. {item['feature']}: {item['importance']:.4f}")
    
    print("\n6. 保存模型...")
    detector.save_model('test_model')
    print(f"   ✓ 模型保存成功")
    
    return detector

def test_risk_assessor(df):
    """测试风险评估模块"""
    print("\n" + "=" * 50)
    print("测试风险评估模块")
    print("=" * 50)
    
    assessor = RiskAssessor()
    
    print("\n1. 单次攻击评估...")
    attack_data = {
        'attack_type': 1,
        'frequency': 5,
        'impact_factor': 1.2
    }
    assessment = assessor.assess_attack(attack_data)
    print(f"   ✓ 评估完成")
    print(f"   - 攻击类型: {assessment['attack_type']}")
    print(f"   - 风险评分: {assessment['risk_score']}")
    print(f"   - 风险等级: {assessment['risk_level']}")
    
    print("\n2. IP风险评估...")
    attacks = [{'attack_type': 1}, {'attack_type': 2}, {'attack_type': 1}]
    ip_risk = assessor.assess_ip_risk('192.168.1.100', attacks)
    print(f"   ✓ IP风险评估完成")
    print(f"   - IP地址: {ip_risk['ip']}")
    print(f"   - 攻击次数: {ip_risk['attack_count']}")
    print(f"   - 风险评分: {ip_risk['risk_score']}")
    print(f"   - 是否拦截: {ip_risk['should_block']}")
    
    print("\n3. 高危IP排行...")
    attacks_df = df.copy()
    attacks_df['attack_type'] = attacks_df['label']
    top_attackers = assessor.get_top_attackers(attacks_df, 5)
    print(f"   ✓ 高危IP分析完成")
    print(f"   - Top 5 攻击IP:")
    for i, attacker in enumerate(top_attackers[:5], 1):
        print(f"     {i}. {attacker['ip']}: {attacker['attack_count']} 次攻击, 评分 {attacker['risk_score']}")
    
    print("\n4. 生成安全报告...")
    report = assessor.generate_security_report(attacks_df)
    print(f"   ✓ 安全报告生成完成")
    print(f"   - 总攻击数: {report['total_attacks']}")
    print(f"   - 攻击类型分布: {report['attack_distribution']}")
    print(f"   - 安全建议数量: {len(report['recommendations'])}")
    
    return assessor

def test_situation_analyzer(df):
    """测试态势分析模块"""
    print("\n" + "=" * 50)
    print("测试态势分析模块")
    print("=" * 50)
    
    analyzer = SituationAnalyzer()
    attacks_df = df.copy()
    attacks_df['attack_type'] = attacks_df['label']
    
    print("\n1. 攻击趋势分析...")
    trend = analyzer.analyze_attack_trend(attacks_df, '24H')
    print(f"   ✓ 趋势分析完成")
    print(f"   - 数据点数量: {len(trend)}")
    
    print("\n2. 攻击类型分布...")
    distribution = analyzer.analyze_attack_distribution(attacks_df)
    print(f"   ✓ 分布分析完成")
    for item in distribution:
        print(f"   - {item['type']}: {item['count']} 次 ({item['percentage']}%)")
    
    print("\n3. 攻击来源分析...")
    sources = analyzer.analyze_attack_source(attacks_df)
    print(f"   ✓ 来源分析完成")
    print(f"   - 攻击IP数量: {len(sources)}")
    if sources:
        print(f"   - Top 1: {sources[0]['ip']} ({sources[0]['count']} 次)")
    
    print("\n4. 地理分布分析...")
    geo_dist = analyzer.analyze_geographic_distribution(attacks_df)
    print(f"   ✓ 地理分布分析完成")
    print(f"   - 国家数量: {len(geo_dist)}")
    if geo_dist:
        print(f"   - Top 3 国家:")
        for i, item in enumerate(geo_dist[:3], 1):
            print(f"     {i}. {item['country']}: {item['count']} 次 ({item['percentage']}%)")
    
    print("\n5. 时间模式分析...")
    pattern = analyzer.analyze_time_pattern(attacks_df)
    print(f"   ✓ 时间模式分析完成")
    print(f"   - 小时数据点: {len(pattern['hourly'])}")
    print(f"   - 每日数据点: {len(pattern['daily'])}")
    
    print("\n6. 安全评分计算...")
    score = analyzer.calculate_security_score(attacks_df, len(df))
    print(f"   ✓ 安全评分: {score}")
    
    print("\n7. 生成态势报告...")
    report = analyzer.generate_situation_report(attacks_df, len(df))
    print(f"   ✓ 态势报告生成完成")
    print(f"   - 总请求数: {report['summary']['total_requests']}")
    print(f"   - 总攻击数: {report['summary']['total_attacks']}")
    print(f"   - 攻击率: {report['summary']['attack_rate']}%")
    print(f"   - 安全评分: {report['summary']['security_score']}")
    
    return analyzer

def main():
    """主测试函数"""
    print("\n" + "=" * 50)
    print("Web 安全态势感知系统 - 功能测试")
    print("=" * 50)
    
    try:
        df, features = test_data_processor()
        
        detector = test_attack_detector(df, features)
        
        assessor = test_risk_assessor(df)
        
        analyzer = test_situation_analyzer(df)
        
        print("\n" + "=" * 50)
        print("✓ 所有测试通过!")
        print("=" * 50)
        print("\n系统功能验证完成，可以正常使用。")
        print("\n启动方式:")
        print("  后端: python app.py")
        print("  前端: cd frontend && npm start")
        
    except Exception as e:
        print(f"\n✗ 测试失败: {str(e)}")
        import traceback
        traceback.print_exc()

if __name__ == '__main__':
    main()
